using System.Text;
using DCCExpressHub.Net.CommandCenter;

namespace DCCExpressHub.Net.Web;

public sealed record DispatcherTurnoutRequirement(
    ushort Address,
    bool Closed);

public sealed record DispatcherLegRequest(
    string OwnerId,
    string OwnerName,
    ushort LocoAddress,
    ushort FromBlockId,
    ushort ToBlockId,
    DispatcherTurnoutRequirement[] Turnouts,
    ushort[] SafetySensors,
    uint[] ResourceTokens,
    int TurnoutLockTimeoutMs = 0,
    int TurnoutSetDelayMs = 250,
    bool? ArrivalOrientationReversed = null)
{
    internal object? StationOwner { get; init; }
    internal Action? SettingTurnouts { get; init; }
}

public sealed record DispatcherLegLeaseInfo(
    string OwnerId,
    string OwnerName,
    ushort LocoAddress,
    ushort FromBlockId,
    ushort ToBlockId,
    ushort[] TurnoutAddresses,
    ushort[] SafetySensors,
    uint[] ResourceTokens,
    string TargetMarker,
    long AcquiredAtMs)
{
    public DispatcherTurnoutRequirement[] TurnoutStates { get; init; } = [];
}

public sealed record DispatcherAcquireResult(
    bool Ok,
    string? Error,
    DispatcherLegLeaseInfo? Lease,
    ushort? BlockingSensor = null,
    ushort? BlockingBlock = null,
    SwitchManLockInfo[]? TurnoutConflicts = null);

public sealed record DispatcherRouteBlockRequirement(
    ushort BlockId,
    ushort SensorAddress);

public sealed record DispatcherRouteTargetLease(
    ushort BlockId,
    string Marker);

public sealed record DispatcherRouteRequest(
    string OwnerId,
    string OwnerName,
    ushort LocoAddress,
    ushort SourceBlockId,
    DispatcherRouteBlockRequirement[] DownstreamBlocks,
    DispatcherTurnoutRequirement[] Turnouts,
    uint[] ResourceTokens,
    int TurnoutLockTimeoutMs = 0,
    int TurnoutSetDelayMs = 250);

public sealed record DispatcherRouteLeaseInfo(
    string OwnerId,
    string OwnerName,
    ushort LocoAddress,
    ushort SourceBlockId,
    ushort DestinationBlockId,
    ushort[] RouteBlockIds,
    ushort[] TurnoutAddresses,
    uint[] ResourceTokens,
    DispatcherRouteTargetLease[] Targets,
    long AcquiredAtMs)
{
    public DispatcherTurnoutRequirement[] TurnoutStates { get; init; } = [];
}

public sealed record DispatcherRouteAcquireResult(
    bool Ok,
    string? Error,
    DispatcherRouteLeaseInfo? Lease,
    ushort? BlockingSensor = null,
    ushort? BlockingBlock = null,
    SwitchManLockInfo[]? TurnoutConflicts = null);

/// <summary>
/// Windows-backend authoritative reservation service for one block-to-block leg.
///
/// Important design rule:
/// a lease protects only the NEXT leg. It never reserves an entire Movement
/// route ahead of the train. This is what allows a train to wait in a station
/// without holding turnouts required by unrelated traffic.
///
/// Acquisition order:
///  1. validate current/source block ownership;
///  2. atomically reserve the destination block in this runtime;
///  3. fail closed on unknown/occupied safety sensors;
///  4. acquire the shared SwitchMan turnout locks;
///  5. re-check block + sensor safety to close the race window;
///  6. set required turnouts while those locks are held;
///  7. publish an owner-specific target-locomotive marker on the destination.
///
/// Any failure rolls back everything already acquired.
/// </summary>
public sealed class DispatcherRuntime
{
    readonly object _gate = new();
    readonly SemaphoreSlim _turnoutCommandGate = new(1, 1);
    long _lastTurnoutCommandAtMs = -1;
    readonly LayoutRuntime _runtime;
    readonly ICommandCenter _commandCenter;
    readonly SwitchManManager _switchMan;
    readonly ILogger<DispatcherRuntime> _log;

    readonly Dictionary<string, DispatcherLegLeaseInfo> _leases =
        new(StringComparer.Ordinal);

    readonly Dictionary<string, ushort> _awaitingSourceOff = new(StringComparer.Ordinal);

    readonly Dictionary<string, DispatcherRouteLeaseInfo> _routeLeases =
        new(StringComparer.Ordinal);

    readonly Dictionary<ushort, string> _destinationOwners = new();
    readonly Dictionary<uint, string> _resourceOwners = new();

    public event Action<DispatcherLegLeaseInfo[]?>? Changed;

    public DispatcherRuntime(
        LayoutRuntime runtime,
        ICommandCenter commandCenter,
        SwitchManManager switchMan,
        ILogger<DispatcherRuntime> log)
    {
        _runtime = runtime;
        _commandCenter = commandCenter;
        _switchMan = switchMan;
        _log = log;

        // A manual/administrative SwitchMan force-release must never leave a
        // Dispatcher lease alive without its physical turnout authority.
        _switchMan.Changed += _ => ReconcileTurnoutAuthority();
        _runtime.SensorTransitionProcessed += ReleaseClearedSources;
    }

    void ReconcileTurnoutAuthority()
    {
        DispatcherLegLeaseInfo[] invalidLegs;
        DispatcherRouteLeaseInfo[] invalidRoutes;

        lock (_gate)
        {
            invalidLegs =
                _leases.Values
                    .Where(lease =>
                        lease.TurnoutAddresses.Any(
                            address =>
                                !_switchMan.IsOwnedBy(
                                    address,
                                    lease.OwnerId)))
                    .ToArray();

            invalidRoutes =
                _routeLeases.Values
                    .Where(lease =>
                        lease.TurnoutAddresses.Any(
                            address =>
                                !_switchMan.IsOwnedBy(
                                    address,
                                    lease.OwnerId)))
                    .ToArray();
        }

        foreach (var lease in invalidLegs)
        {
            _log.LogWarning(
                "Dispatcher lease {OwnerId} lost turnout authority; releasing leg {FromBlock}->{ToBlock}",
                lease.OwnerId,
                lease.FromBlockId,
                lease.ToBlockId);

            ReleaseLeg(
                lease.OwnerId);
        }

        foreach (var lease in invalidRoutes)
        {
            _log.LogWarning(
                "Dispatcher route lease {OwnerId} lost turnout authority; releasing route {SourceBlock}->{DestinationBlock}",
                lease.OwnerId,
                lease.SourceBlockId,
                lease.DestinationBlockId);

            ReleaseRoute(
                lease.OwnerId);
        }
    }

    public DispatcherLegLeaseInfo[] Snapshot()
    {
        lock (_gate)
            return _leases.Values
                .OrderBy(x => x.AcquiredAtMs)
                .ToArray();
    }

    public DispatcherRouteLeaseInfo[] RouteSnapshot()
    {
        lock (_gate)
            return _routeLeases.Values
                .OrderBy(x => x.AcquiredAtMs)
                .ToArray();
    }

    static ushort[] NormalizeSensors(IEnumerable<ushort>? sensors) =>
        (sensors ?? Array.Empty<ushort>())
            .Where(x => x > 0)
            .Distinct()
            .OrderBy(x => x)
            .ToArray();

    public static uint ResourceToken(
        string resourceKey)
    {
        uint hash =
            2166136261u;

        foreach (var value in
                 Encoding.UTF8.GetBytes(
                     resourceKey ?? ""))
        {
            hash ^=
                value;

            hash =
                unchecked(
                    hash *
                    16777619u);
        }

        return hash == 0
            ? 1u
            : hash;
    }

    static uint BlockResourceToken(
        ushort blockId) =>
        ResourceToken(
            "block:" +
            blockId);

    public string? SetBlockClosure(ushort id, bool closed, string reason = "")
    {
        lock (_gate)
        {
            var token = BlockResourceToken(id);
            if (closed && (_resourceOwners.ContainsKey(token) || _destinationOwners.ContainsKey(id) ||
                _stationSections.Values.Any(s => s.Tokens.Contains(token)))) return "busy";
            var error = _runtime.ChangeClosure(id, closed, reason);
            if (error != null) return error;
        }
        _runtime.PublishClosures();
        return null;
    }

    bool IncludesClosedBlock(IReadOnlyCollection<uint> tokens) =>
        _runtime.ClosedBlockIds().Any(id => tokens.Contains(BlockResourceToken(id)));

    static uint[] NormalizeResources(
        ushort fromBlockId,
        ushort toBlockId,
        IEnumerable<uint>? resourceTokens)
    {
        var tokens =
            new HashSet<uint>
            {
                BlockResourceToken(
                    fromBlockId),
                BlockResourceToken(
                    toBlockId)
            };

        foreach (var token in
                 resourceTokens ??
                 Array.Empty<uint>())
        {
            if (token != 0)
                tokens.Add(
                    token);
        }

        return tokens
            .OrderBy(
                token =>
                    token)
            .ToArray();
    }


    static DispatcherTurnoutRequirement[] NormalizeTurnouts(
        IEnumerable<DispatcherTurnoutRequirement>? turnouts)
    {
        var result =
            new Dictionary<ushort, bool>();

        foreach (var item in turnouts ?? Array.Empty<DispatcherTurnoutRequirement>())
        {
            if (item.Address is < 1 or > 32767)
                throw new ArgumentException("invalid_turnout_address");

            if (result.TryGetValue(item.Address, out var old) &&
                old != item.Closed)
                throw new ArgumentException("contradictory_turnout_requirement");

            result[item.Address] = item.Closed;
        }

        return result
            .OrderBy(x => x.Key)
            .Select(x => new DispatcherTurnoutRequirement(x.Key, x.Value))
            .ToArray();
    }

    RuntimeBlock? FindBlock(ushort blockId) =>
        _runtime.BlocksForPersistence()
            .FirstOrDefault(x => x.Id == blockId);

    string? ValidateSourceBlock(
        ushort fromBlockId,
        ushort locoAddress)
    {
        var source = FindBlock(fromBlockId);

        if (source is null)
            return "source_block_not_found";

        if (_runtime.IsBlockClosed(source.Id)) return "block_closed:" + source.Name;
        if (!source.Occupied)
            return "source_block_empty";

        if (source.LocoAddress == 0)
            return "source_loco_unknown";

        if (source.LocoAddress != locoAddress)
            return "source_loco_mismatch";

        return null;
    }

    string? ValidateDestinationBlock(
        ushort toBlockId)
    {
        var destination = FindBlock(toBlockId);

        if (destination is null)
            return "destination_block_not_found";

        if (_runtime.IsBlockClosed(destination.Id)) return "block_closed:" + destination.Name;
        if (destination.HasRuntimeState || destination.TrailingLoco != 0)
            return "destination_block_busy";

        return null;
    }

    (bool Ok, ushort? BlockingSensor) SensorsFree(
        IReadOnlyList<ushort> sensors)
    {
        if (_runtime.ReedDetectionMode)
            return (true, null); // Block/segment leases and turnout locks still apply.

        foreach (var address in sensors)
        {
            // UNKNOWN is deliberately unsafe.
            if (!_runtime.TryGetSensorState(address, out var on) || on)
                return (false, address);
        }

        return (true, null);
    }

    // A station claim bridges successive leg leases. It grants no throttle
    // authority: each individual leg still needs SwitchMan and live feedback.
    readonly Dictionary<object, (int Address, HashSet<uint> Tokens)> _stationSections = new();
    readonly Dictionary<string, uint[]> _turnoutRequests = new();

    static uint[] TurnoutTokens(DispatcherTurnoutRequirement[] turnouts) =>
        turnouts.Select(t => ResourceToken("turnout:" + t.Address)).ToArray();

    internal bool StationSectionBusy(int address, HashSet<uint> tokens)
    {
        lock (_gate)
            return _stationSections.Values.Any(s => s.Address != address && s.Tokens.Overlaps(tokens));
    }

    internal bool TryClaimStationSection(object owner, int address, HashSet<uint> tokens)
    {
        lock (_gate)
        {
            if (IncludesClosedBlock(tokens) || _stationSections.Any(s => s.Key != owner && s.Value.Tokens.Overlaps(tokens)) ||
                tokens.Any(_resourceOwners.ContainsKey) || _turnoutRequests.Values.Any(tokens.Overlaps))
                return false;
            _stationSections[owner] = (address, tokens);
            return true;
        }
    }

    internal void ReleaseStationSection(object owner)
    {
        lock (_gate) _stationSections.Remove(owner);
    }

    bool SectionConflict(object? owner, IReadOnlyList<uint> tokens, uint[] turnouts) =>
        _stationSections.Any(s => s.Key != owner &&
            (s.Value.Tokens.Overlaps(tokens) || s.Value.Tokens.Overlaps(turnouts)));

    bool TryReserveLegResources(
        ushort destinationBlockId,
        string ownerId,
        IReadOnlyList<uint> resourceTokens,
        uint[] turnoutTokens,
        object? stationOwner,
        out uint? blockingResource)
    {
        lock (_gate)
        {
            blockingResource =
                null;
            if (IncludesClosedBlock(resourceTokens)) return false;

            if (_destinationOwners.TryGetValue(
                    destinationBlockId,
                    out var destinationOwner) &&
                !string.Equals(
                    destinationOwner,
                    ownerId,
                    StringComparison.Ordinal))
            {
                blockingResource =
                    BlockResourceToken(
                        destinationBlockId);

                return false;
            }

            if (SectionConflict(stationOwner, resourceTokens, turnoutTokens)) return false;

            foreach (var key in resourceTokens)
            {
                if (_resourceOwners.TryGetValue(
                        key,
                        out var existingOwner) &&
                    !string.Equals(
                        existingOwner,
                        ownerId,
                        StringComparison.Ordinal))
                {
                    blockingResource =
                        key;

                    return false;
                }
            }

            _destinationOwners[
                destinationBlockId] =
                ownerId;

            foreach (var key in resourceTokens)
                _resourceOwners[key] =
                    ownerId;

            if (turnoutTokens.Length > 0) _turnoutRequests[ownerId] = turnoutTokens;
            return true;
        }
    }

    void ReleaseLegResources(
        ushort destinationBlockId,
        string ownerId,
        IEnumerable<uint> resourceTokens)
    {
        lock (_gate)
        {
            _turnoutRequests.Remove(ownerId);
            if (_destinationOwners.TryGetValue(
                    destinationBlockId,
                    out var destinationOwner) &&
                string.Equals(
                    destinationOwner,
                    ownerId,
                    StringComparison.Ordinal))
                _destinationOwners.Remove(
                    destinationBlockId);

            foreach (var key in resourceTokens)
            {
                if (_resourceOwners.TryGetValue(
                        key,
                        out var existingOwner) &&
                    string.Equals(
                        existingOwner,
                        ownerId,
                        StringComparison.Ordinal))
                    _resourceOwners.Remove(
                        key);
            }
        }
    }

    bool TryReserveResources(
        string ownerId,
        IReadOnlyList<uint> resourceTokens,
        uint[] turnoutTokens,
        out uint? blockingResource)
    {
        lock (_gate)
        {
            blockingResource =
                null;
            if (IncludesClosedBlock(resourceTokens)) return false;

            if (SectionConflict(null, resourceTokens, turnoutTokens)) return false;

            foreach (var key in resourceTokens)
            {
                if (_resourceOwners.TryGetValue(
                        key,
                        out var existingOwner) &&
                    !string.Equals(
                        existingOwner,
                        ownerId,
                        StringComparison.Ordinal))
                {
                    blockingResource =
                        key;
                    return false;
                }
            }

            foreach (var key in resourceTokens)
                _resourceOwners[key] =
                    ownerId;

            if (turnoutTokens.Length > 0) _turnoutRequests[ownerId] = turnoutTokens;
            return true;
        }
    }

    void ReleaseResources(
        string ownerId,
        IEnumerable<uint> resourceTokens)
    {
        lock (_gate)
        {
            _turnoutRequests.Remove(ownerId);
            foreach (var key in resourceTokens)
            {
                if (_resourceOwners.TryGetValue(
                        key,
                        out var existingOwner) &&
                    string.Equals(
                        existingOwner,
                        ownerId,
                        StringComparison.Ordinal))
                    _resourceOwners.Remove(
                        key);
            }
        }
    }

    static uint[] NormalizeRouteResources(
        ushort sourceBlockId,
        IEnumerable<DispatcherRouteBlockRequirement> downstreamBlocks,
        IEnumerable<uint>? resourceTokens)
    {
        var tokens =
            new HashSet<uint>
            {
                BlockResourceToken(
                    sourceBlockId)
            };

        foreach (var block in downstreamBlocks)
            tokens.Add(
                BlockResourceToken(
                    block.BlockId));

        foreach (var token in
                 resourceTokens ??
                 Array.Empty<uint>())
        {
            if (token != 0)
                tokens.Add(
                    token);
        }

        return tokens
            .OrderBy(
                token =>
                    token)
            .ToArray();
    }

    string? ValidateRouteBlocks(
        IReadOnlyList<DispatcherRouteBlockRequirement> blocks,
        out ushort? blockingSensor,
        out ushort? blockingBlock)
    {
        blockingSensor =
            null;
        blockingBlock =
            null;

        foreach (var requirement in blocks)
        {
            var block =
                FindBlock(
                    requirement.BlockId);

            if (block is null)
            {
                blockingBlock =
                    requirement.BlockId;
                return "destination_block_not_found";
            }

            if (_runtime.IsBlockClosed(block.Id))
            {
                blockingBlock = block.Id;
                return "block_closed:" + block.Name;
            }

            if (block.HasRuntimeState)
            {
                blockingBlock =
                    requirement.BlockId;
                return "destination_block_busy";
            }

            if (!_runtime.ReedDetectionMode && requirement.SensorAddress > 0 &&
                (
                    !_runtime.TryGetSensorState(
                        requirement.SensorAddress,
                        out var occupied) ||
                    occupied
                ))
            {
                blockingSensor =
                    requirement.SensorAddress;
                blockingBlock =
                    requirement.BlockId;
                return "safety_sensor_not_free";
            }
        }

        return null;
    }

    static string CreateTargetMarker(
        ushort locoAddress,
        string ownerId) =>
        RuntimeBlock.TargetLocoPrefix +
        locoAddress +
        ":" +
        Uri.EscapeDataString(ownerId);

    async Task<bool> SetTurnoutAsync(
        DispatcherTurnoutRequirement requirement,
        string ownerId,
        CancellationToken ct)
    {
        var turnout =
            _runtime.FindAccessory(
                RuntimeAccessoryKind.Turnout,
                requirement.Address);

        if (turnout is null ||
            (requirement.Address > 2048 && !turnout.TurnoutDccExId))
            return false;

        if (!_switchMan.IsOwnedBy(requirement.Address, ownerId))
            return false;

        // Basic DCC turnout state is only a cached/last-known state. On Z21-
        // compatible stations a previously sent command may have been lost even though
        // the Hub cache already contains the requested position. Re-assert Basic DCC
        // turnouts for every protected route acquisition; SetTurnoutAsync performs the
        // command-station feedback confirmation.
        //
        // Extended/VPin outputs may skip a command only for a live match.
        // Native <T> is ALWAYS reasserted for a protected route acquisition.
        if ((turnout.TurnoutExtended ||
             turnout.TurnoutVPin) &&
            _runtime.TryGetConfirmedTurnoutClosed(
                requirement.Address,
                out var current) &&
            current == requirement.Closed)
            return true;

        var physicalValue =
            requirement.Closed
                ? turnout.ClosedValue
                : !turnout.ClosedValue;

        bool ok;

        if (turnout.TurnoutExtended)
        {
            var aspect =
                requirement.Closed
                    ? turnout.TurnoutClosedAspect
                    : turnout.TurnoutOpenedAspect;

            ok = await _commandCenter.SetSignalAspectAsync(
                requirement.Address,
                aspect,
                ct);

            if (ok)
                _runtime.SetSignal(
                    requirement.Address,
                    aspect);
        }
        else if (turnout.TurnoutDccExId)
        {
            ok = await _commandCenter.SetDccExTurnoutAsync(requirement.Address, physicalValue, ct);
            if (ok) _runtime.SetDccExTurnoutState(requirement.Address, physicalValue);
        }
        else if (turnout.TurnoutVPin)
        {
            ok = await _commandCenter.SetVPinAsync(
                requirement.Address,
                physicalValue,
                ct);

            if (ok)
                _runtime.SetVPin(
                    requirement.Address,
                    physicalValue);
        }
        else
        {
            ok = await _commandCenter.SetTurnoutAsync(
                requirement.Address,
                physicalValue,
                ct);

            if (ok)
                _runtime.SetTurnout(
                    requirement.Address,
                    physicalValue);
        }

        return ok;
    }

    async Task<bool> SetTurnoutWithIntervalAsync(
        DispatcherTurnoutRequirement requirement, string ownerId, CancellationToken ct)
    {
        await _turnoutCommandGate.WaitAsync(ct);
        try
        {
            var interval = _runtime.TurnoutCommandIntervalMs;
            if (_lastTurnoutCommandAtMs >= 0)
            {
                var remaining = interval - (Environment.TickCount64 - _lastTurnoutCommandAtMs);
                if (remaining > 0) await Task.Delay((int)remaining, ct);
            }
            var sent = await SetTurnoutAsync(requirement, ownerId, ct);
            if (sent) _lastTurnoutCommandAtMs = Environment.TickCount64;
            return sent;
        }
        finally { _turnoutCommandGate.Release(); }
    }

    public async Task<DispatcherAcquireResult> AcquireLegAsync(
        DispatcherLegRequest request,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.OwnerId) ||
            request.OwnerId.Length > 240)
            return new(false, "invalid_owner", null);

        if (request.LocoAddress is < 1 or > 10239)
            return new(false, "invalid_loco_address", null);

        if (request.FromBlockId == 0 ||
            request.ToBlockId == 0 ||
            request.FromBlockId == request.ToBlockId)
            return new(false, "invalid_block_leg", null);

        lock (_gate)
        {
            if (_leases.ContainsKey(request.OwnerId))
                return new(false, "owner_already_has_leg", null);
        }

        DispatcherTurnoutRequirement[] turnouts;

        try
        {
            turnouts =
                NormalizeTurnouts(request.Turnouts);
        }
        catch (ArgumentException ex)
        {
            return new(false, ex.Message, null);
        }

        var sensors =
            NormalizeSensors(request.SafetySensors);

        var resourceTokens =
            NormalizeResources(
                request.FromBlockId,
                request.ToBlockId,
                request.ResourceTokens);

        var sourceError =
            ValidateSourceBlock(
                request.FromBlockId,
                request.LocoAddress);

        if (sourceError is not null)
            return new(false, sourceError, null, BlockingBlock: request.FromBlockId);

        var destinationError =
            ValidateDestinationBlock(
                request.ToBlockId);

        if (destinationError is not null)
            return new(false, destinationError, null, BlockingBlock: request.ToBlockId);

        if (!TryReserveLegResources(
                request.ToBlockId,
                request.OwnerId,
                resourceTokens,
                TurnoutTokens(turnouts),
                request.StationOwner,
                out var blockingResource))
            return new(
                false,
                "dispatcher_resource_locked",
                null,
                BlockingBlock:
                    blockingResource ==
                        BlockResourceToken(
                            request.ToBlockId)
                        ? request.ToBlockId
                        : null);

        var turnoutAddresses =
            turnouts
                .Select(x => x.Address)
                .ToArray();

        var switchManAcquired = false;
        var markerSet = false;
        var marker =
            CreateTargetMarker(
                request.LocoAddress,
                request.OwnerId);

        try
        {
            var safety =
                SensorsFree(sensors);

            if (!safety.Ok)
                return new(
                    false,
                    "safety_sensor_not_free",
                    null,
                    BlockingSensor: safety.BlockingSensor);

            // Re-check the destination after taking the in-process reservation.
            destinationError =
                ValidateDestinationBlock(
                    request.ToBlockId);

            if (destinationError is not null)
                return new(
                    false,
                    destinationError,
                    null,
                    BlockingBlock: request.ToBlockId);

            if (turnoutAddresses.Length > 0)
            {
                foreach (var address in turnoutAddresses)
                {
                    if (_runtime.FindAccessory(
                            RuntimeAccessoryKind.Turnout,
                            address) is null)
                        return new(false, "turnout_not_found", null);
                }

                SwitchManAcquireResult turnoutLease;

                try
                {
                    turnoutLease =
                        await _switchMan.AcquireAsync(
                            turnoutAddresses,
                            request.OwnerId,
                            string.IsNullOrWhiteSpace(request.OwnerName)
                                ? request.OwnerId
                                : request.OwnerName.Trim(),
                            Math.Clamp(
                                request.TurnoutLockTimeoutMs,
                                0,
                                600000),
                            ct);
                }
                catch (OperationCanceledException)
                {
                    throw;
                }

                if (!turnoutLease.Ok)
                    return new(
                        false,
                        turnoutLease.Error ?? "turnout_lock_failed",
                        null,
                        TurnoutConflicts: turnoutLease.Conflicts);

                switchManAcquired = true;
            }

            // Safety is checked again AFTER turnout locks have been acquired.
            // Nothing is allowed to become "safe by assumption" while waiting.
            sourceError =
                ValidateSourceBlock(
                    request.FromBlockId,
                    request.LocoAddress);

            if (sourceError is not null)
                return new(false, sourceError, null, BlockingBlock: request.FromBlockId);

            destinationError =
                ValidateDestinationBlock(
                    request.ToBlockId);

            if (destinationError is not null)
                return new(false, destinationError, null, BlockingBlock: request.ToBlockId);

            safety =
                SensorsFree(sensors);

            if (!safety.Ok)
                return new(
                    false,
                    "safety_sensor_not_free",
                    null,
                    BlockingSensor: safety.BlockingSensor);

            if (turnouts.Length > 0) request.SettingTurnouts?.Invoke();
            long lastTurnoutReadyAtMs = 0;
            for (
                var index = 0;
                index < turnouts.Length;
                index++)
            {
                ct.ThrowIfCancellationRequested();

                var turnout =
                    turnouts[index];

                var runtimeTurnout =
                    _runtime.FindAccessory(
                        RuntimeAccessoryKind.Turnout,
                        turnout.Address);

                var needsChange =
                    runtimeTurnout is null ||
                    (!runtimeTurnout.TurnoutExtended &&
                     !runtimeTurnout.TurnoutVPin) ||
                    !_runtime.TryGetConfirmedTurnoutClosed(
                        turnout.Address,
                        out var currentClosed) ||
                    currentClosed !=
                        turnout.Closed;

                _log.LogInformation(
                    "Dispatcher automated turnout owner={Owner}, loco=#{Loco}, leg={From}->{To}, index={Index}/{Total}, address=#{Address}, closed={Closed} (command about to send)",
                    request.OwnerId, request.LocoAddress, request.FromBlockId,
                    request.ToBlockId, index + 1, turnouts.Length,
                    turnout.Address, turnout.Closed);

                if (!await SetTurnoutWithIntervalAsync(
                        turnout,
                        request.OwnerId,
                        ct))
                    return new(
                        false,
                        "turnout_command_failed",
                        null);

                /*
                 * Match the proven browser runtime behavior: after an actual
                 * turnout change leave a short mechanical/command-station
                 * settling interval before issuing the next turnout command.
                 */
                if (needsChange)
                    lastTurnoutReadyAtMs = Math.Max(lastTurnoutReadyAtMs,
                        Environment.TickCount64 + _runtime.TurnoutSettlingTimeMs);
            }

            if (lastTurnoutReadyAtMs > Environment.TickCount64)
                await Task.Delay((int)(lastTurnoutReadyAtMs - Environment.TickCount64), ct);

            // Final safety check after physical turnout commands.
            destinationError =
                ValidateDestinationBlock(
                    request.ToBlockId);

            if (destinationError is not null)
                return new(false, destinationError, null, BlockingBlock: request.ToBlockId);

            safety =
                SensorsFree(sensors);

            if (!safety.Ok)
                return new(
                    false,
                    "safety_sensor_not_free",
                    null,
                    BlockingSensor: safety.BlockingSensor);

            if (!_runtime.TryReserveTargetBlock(
                    request.ToBlockId,
                    marker,
                    request.FromBlockId,
                    request.ArrivalOrientationReversed))
                return new(
                    false,
                    "target_block_marker_failed",
                    null,
                    BlockingBlock: request.ToBlockId);

            markerSet = true;

            var lease =
                new DispatcherLegLeaseInfo(
                    request.OwnerId,
                    string.IsNullOrWhiteSpace(request.OwnerName)
                        ? request.OwnerId
                        : request.OwnerName.Trim(),
                    request.LocoAddress,
                    request.FromBlockId,
                    request.ToBlockId,
                    turnoutAddresses,
                    sensors,
                    resourceTokens,
                    marker,
                    Environment.TickCount64) { TurnoutStates = turnouts };

            lock (_gate)
                _leases[request.OwnerId] = lease;

            _log.LogInformation(
                "Dispatcher acquired leg {FromBlock}->{ToBlock} for loco #{LocoAddress}, owner {OwnerId}; turnouts=[{Turnouts}], safetySensors=[{SafetySensors}]",
                request.FromBlockId,
                request.ToBlockId,
                request.LocoAddress,
                request.OwnerId,
                string.Join(",", turnoutAddresses),
                string.Join(",", sensors));

            Changed?.Invoke(Snapshot());

            return new(true, null, lease);
        }
        finally
        {
            bool committed;

            lock (_gate)
                committed = _leases.ContainsKey(request.OwnerId);

            if (!committed)
            {
                if (markerSet)
                    _runtime.RemoveBlock(
                        request.ToBlockId,
                        marker);

                if (switchManAcquired)
                    _switchMan.ReleaseOwned(
                        turnoutAddresses,
                        request.OwnerId);

                ReleaseLegResources(
                    request.ToBlockId,
                    request.OwnerId,
                    resourceTokens);
            }
        }
    }

    public async Task<DispatcherRouteAcquireResult> AcquireRouteAsync(
        DispatcherRouteRequest request,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.OwnerId) ||
            request.OwnerId.Length > 240)
            return new(false, "invalid_owner", null);

        if (request.LocoAddress is < 1 or > 10239 ||
            request.SourceBlockId == 0)
            return new(false, "invalid_dispatcher_route", null);

        var downstream =
            (request.DownstreamBlocks ?? [])
                .Where(block =>
                    block.BlockId > 0 &&
                    block.BlockId !=
                        request.SourceBlockId)
                .GroupBy(block =>
                    block.BlockId)
                .Select(group =>
                    group.First())
                .ToArray();

        if (downstream.Length == 0)
            return new(false, "invalid_dispatcher_route", null);

        lock (_gate)
        {
            if (_routeLeases.ContainsKey(
                    request.OwnerId) ||
                _leases.ContainsKey(
                    request.OwnerId))
                return new(false, "owner_already_has_dispatcher_lease", null);
        }

        DispatcherTurnoutRequirement[] turnouts;

        try
        {
            turnouts =
                NormalizeTurnouts(
                    request.Turnouts);
        }
        catch (ArgumentException ex)
        {
            return new(false, ex.Message, null);
        }

        var sourceError =
            ValidateSourceBlock(
                request.SourceBlockId,
                request.LocoAddress);

        if (sourceError is not null)
            return new(
                false,
                sourceError,
                null,
                BlockingBlock:
                    request.SourceBlockId);

        var blockError =
            ValidateRouteBlocks(
                downstream,
                out var blockingSensor,
                out var blockingBlock);

        if (blockError is not null)
            return new(
                false,
                blockError,
                null,
                BlockingSensor:
                    blockingSensor,
                BlockingBlock:
                    blockingBlock);

        var resourceTokens =
            NormalizeRouteResources(
                request.SourceBlockId,
                downstream,
                request.ResourceTokens);

        if (!TryReserveResources(
                request.OwnerId,
                resourceTokens,
                TurnoutTokens(turnouts),
                out var blockingResource))
            return new(
                false,
                "dispatcher_resource_locked",
                null);

        var turnoutAddresses =
            turnouts
                .Select(turnout =>
                    turnout.Address)
                .ToArray();

        var switchManAcquired =
            false;

        var targets =
            new List<DispatcherRouteTargetLease>();

        try
        {
            foreach (var address in turnoutAddresses)
            {
                if (_runtime.FindAccessory(
                        RuntimeAccessoryKind.Turnout,
                        address) is null)
                    return new(
                        false,
                        "turnout_not_found",
                        null);
            }

            if (turnoutAddresses.Length > 0)
            {
                var turnoutLease =
                    await _switchMan.AcquireAsync(
                        turnoutAddresses,
                        request.OwnerId,
                        string.IsNullOrWhiteSpace(
                            request.OwnerName)
                            ? request.OwnerId
                            : request.OwnerName.Trim(),
                        Math.Clamp(
                            request.TurnoutLockTimeoutMs,
                            0,
                            600000),
                        ct);

                if (!turnoutLease.Ok)
                    return new(
                        false,
                        turnoutLease.Error ??
                            "turnout_lock_failed",
                        null,
                        TurnoutConflicts:
                            turnoutLease.Conflicts);

                switchManAcquired =
                    true;
            }

            sourceError =
                ValidateSourceBlock(
                    request.SourceBlockId,
                    request.LocoAddress);

            if (sourceError is not null)
                return new(
                    false,
                    sourceError,
                    null,
                    BlockingBlock:
                        request.SourceBlockId);

            blockError =
                ValidateRouteBlocks(
                    downstream,
                    out blockingSensor,
                    out blockingBlock);

            if (blockError is not null)
                return new(
                    false,
                    blockError,
                    null,
                    BlockingSensor:
                        blockingSensor,
                    BlockingBlock:
                        blockingBlock);

            long lastTurnoutReadyAtMs = 0;
            for (
                var index = 0;
                index < turnouts.Length;
                index++)
            {
                ct.ThrowIfCancellationRequested();

                var turnout =
                    turnouts[index];

                var runtimeTurnout =
                    _runtime.FindAccessory(
                        RuntimeAccessoryKind.Turnout,
                        turnout.Address);

                var needsChange =
                    runtimeTurnout is null ||
                    (!runtimeTurnout.TurnoutExtended &&
                     !runtimeTurnout.TurnoutVPin) ||
                    !_runtime.TryGetConfirmedTurnoutClosed(
                        turnout.Address,
                        out var currentClosed) ||
                    currentClosed !=
                        turnout.Closed;

                _log.LogInformation(
                    "Dispatcher automated turnout owner={Owner}, loco=#{Loco}, leg={From}->{To}, index={Index}/{Total}, address=#{Address}, closed={Closed} (command about to send)",
                    request.OwnerId, request.LocoAddress, request.SourceBlockId,
                    request.DownstreamBlocks.LastOrDefault()?.BlockId ?? 0, index + 1, turnouts.Length,
                    turnout.Address, turnout.Closed);

                if (!await SetTurnoutWithIntervalAsync(
                        turnout,
                        request.OwnerId,
                        ct))
                    return new(
                        false,
                        "turnout_command_failed",
                        null);

                if (needsChange)
                    lastTurnoutReadyAtMs = Math.Max(lastTurnoutReadyAtMs,
                        Environment.TickCount64 + _runtime.TurnoutSettlingTimeMs);
            }

            if (lastTurnoutReadyAtMs > Environment.TickCount64)
                await Task.Delay((int)(lastTurnoutReadyAtMs - Environment.TickCount64), ct);

            sourceError =
                ValidateSourceBlock(
                    request.SourceBlockId,
                    request.LocoAddress);

            if (sourceError is not null)
                return new(
                    false,
                    sourceError,
                    null,
                    BlockingBlock:
                        request.SourceBlockId);

            blockError =
                ValidateRouteBlocks(
                    downstream,
                    out blockingSensor,
                    out blockingBlock);

            if (blockError is not null)
                return new(
                    false,
                    blockError,
                    null,
                    BlockingSensor:
                        blockingSensor,
                    BlockingBlock:
                        blockingBlock);

            foreach (var block in downstream)
            {
                var marker =
                    CreateTargetMarker(
                        request.LocoAddress,
                        request.OwnerId +
                            ":" +
                            block.BlockId);

                if (!_runtime.TryReserveTargetBlock(
                        block.BlockId,
                        marker))
                    return new(
                        false,
                        "target_block_marker_failed",
                        null,
                        BlockingBlock:
                            block.BlockId);

                targets.Add(
                    new DispatcherRouteTargetLease(
                        block.BlockId,
                        marker));
            }

            var routeBlockIds =
                new[]
                {
                    request.SourceBlockId
                }
                .Concat(
                    downstream.Select(block =>
                        block.BlockId))
                .ToArray();

            var lease =
                new DispatcherRouteLeaseInfo(
                    request.OwnerId,
                    string.IsNullOrWhiteSpace(
                        request.OwnerName)
                        ? request.OwnerId
                        : request.OwnerName.Trim(),
                    request.LocoAddress,
                    request.SourceBlockId,
                    downstream[^1].BlockId,
                    routeBlockIds,
                    turnoutAddresses,
                    resourceTokens,
                    targets.ToArray(),
                    Environment.TickCount64) { TurnoutStates = turnouts };

            lock (_gate)
                _routeLeases[
                    request.OwnerId] =
                    lease;

            _log.LogInformation(
                "Dispatcher acquired full route {SourceBlock}->{DestinationBlock} for loco #{LocoAddress}, owner {OwnerId}",
                lease.SourceBlockId,
                lease.DestinationBlockId,
                lease.LocoAddress,
                lease.OwnerId);

            Changed?.Invoke(
                Snapshot());

            return new(
                true,
                null,
                lease);
        }
        finally
        {
            bool committed;

            lock (_gate)
                committed =
                    _routeLeases.ContainsKey(
                        request.OwnerId);

            if (!committed)
            {
                foreach (var target in targets)
                    _runtime.RemoveBlock(
                        target.BlockId,
                        target.Marker);

                if (switchManAcquired)
                    _switchMan.ReleaseOwned(
                        turnoutAddresses,
                        request.OwnerId);

                ReleaseResources(
                    request.OwnerId,
                    resourceTokens);
            }
        }
    }

    public bool CommitRoute(
        string ownerId)
    {
        DispatcherRouteLeaseInfo? lease;

        lock (_gate)
        {
            if (!_routeLeases.TryGetValue(
                    ownerId,
                    out lease))
                return false;
        }

        var sourceError =
            ValidateSourceBlock(
                lease.SourceBlockId,
                lease.LocoAddress);

        if (sourceError is not null)
            return false;

        foreach (var target in lease.Targets)
        {
            var block =
                FindBlock(
                    target.BlockId);

            if (block is null ||
                block.LocoAddress != 0 ||
                !string.Equals(
                    block.LocoId,
                    target.Marker,
                    StringComparison.Ordinal))
                return false;
        }

        /*
         * SetBlock moves the actual locomotive assignment atomically within
         * LayoutRuntime: the old source occurrence is cleared as the
         * destination becomes the real occupied block. Intermediate targets
         * remain owner-marked until ReleaseRoute removes them below.
         */
        if (!_runtime.SetBlock(
                lease.DestinationBlockId,
                "",
                lease.LocoAddress))
            return false;

        return ReleaseRoute(
            ownerId);
    }

    public bool ReleaseRoute(
        string ownerId)
    {
        if (string.IsNullOrWhiteSpace(
                ownerId))
            return false;

        DispatcherRouteLeaseInfo? lease;

        lock (_gate)
        {
            if (!_routeLeases.Remove(
                    ownerId,
                    out lease))
                return false;
        }

        foreach (var target in lease.Targets)
            _runtime.RemoveBlock(
                target.BlockId,
                target.Marker);

        _switchMan.ReleaseOwned(
            lease.TurnoutAddresses,
            ownerId);

        ReleaseResources(
            ownerId,
            lease.ResourceTokens);

        _log.LogInformation(
            "Dispatcher released full route {SourceBlock}->{DestinationBlock} for loco #{LocoAddress}, owner {OwnerId}",
            lease.SourceBlockId,
            lease.DestinationBlockId,
            lease.LocoAddress,
            ownerId);

        Changed?.Invoke(
            Snapshot());

        return true;
    }

    public DispatcherAcquireResult ValidateHeldLegAuthority(
        string ownerId)
    {
        DispatcherLegLeaseInfo? lease;

        lock (_gate)
        {
            if (!_leases.TryGetValue(
                    ownerId,
                    out lease))
                return new(
                    false,
                    "dispatcher_lease_not_found",
                    null);
        }

        var destination =
            FindBlock(
                lease.ToBlockId);

        if (destination is null)
            return new(
                false,
                "destination_block_not_found",
                lease,
                BlockingBlock:
                    lease.ToBlockId);

        // A reed ON report can promote our own target reservation to a real
        // loco assignment before the Movement coroutine observes ARRIVED.
        // That also clears the locomotive from its old source block.
        // This is a valid arrival, not lost source/target authority.
        var reedArrivalCommitted =
            _runtime.ReedDetectionMode &&
            destination.LocoAddress == lease.LocoAddress;

        if (!reedArrivalCommitted)
        {
            var sourceError =
                ValidateSourceBlock(
                    lease.FromBlockId,
                    lease.LocoAddress);

            if (sourceError is not null)
                return new(
                    false,
                    sourceError,
                    lease,
                    BlockingBlock:
                        lease.FromBlockId);
        }

        if (!reedArrivalCommitted &&
            (destination.LocoAddress != 0 ||
             !string.Equals(
                 destination.LocoId,
                 lease.TargetMarker,
                 StringComparison.Ordinal)))
            return new(
                false,
                "destination_target_lost",
                lease,
                BlockingBlock:
                    lease.ToBlockId);

        lock (_gate)
        {
            foreach (var key in
                     lease.ResourceTokens)
            {
                if (!_resourceOwners.TryGetValue(
                        key,
                        out var resourceOwner) ||
                    !string.Equals(
                        resourceOwner,
                        ownerId,
                        StringComparison.Ordinal))
                    return new(
                        false,
                        "dispatcher_resource_authority_lost:" +
                            key,
                        lease);
            }
        }

        foreach (var address in
                 lease.TurnoutAddresses)
        {
            if (!_switchMan.IsOwnedBy(
                    address,
                    ownerId))
                return new(
                    false,
                    "turnout_authority_lost",
                    lease);
        }

        return new(
            true,
            null,
            lease);
    }

    public DispatcherAcquireResult ValidateHeldLeg(
        string ownerId)
    {
        DispatcherLegLeaseInfo? lease;

        lock (_gate)
        {
            if (!_leases.TryGetValue(
                    ownerId,
                    out lease))
                return new(
                    false,
                    "dispatcher_lease_not_found",
                    null);
        }

        var sourceError =
            ValidateSourceBlock(
                lease.FromBlockId,
                lease.LocoAddress);

        if (sourceError is not null)
            return new(
                false,
                sourceError,
                lease,
                BlockingBlock:
                    lease.FromBlockId);

        var destination =
            FindBlock(
                lease.ToBlockId);

        if (destination is null)
            return new(
                false,
                "destination_block_not_found",
                lease,
                BlockingBlock:
                    lease.ToBlockId);

        if (destination.LocoAddress != 0 ||
            !string.Equals(
                destination.LocoId,
                lease.TargetMarker,
                StringComparison.Ordinal))
            return new(
                false,
                "destination_target_lost",
                lease,
                BlockingBlock:
                    lease.ToBlockId);

        lock (_gate)
        {
            foreach (var key in lease.ResourceTokens)
            {
                if (!_resourceOwners.TryGetValue(
                        key,
                        out var resourceOwner) ||
                    !string.Equals(
                        resourceOwner,
                        ownerId,
                        StringComparison.Ordinal))
                    return new(
                        false,
                        "dispatcher_resource_authority_lost:" +
                            key,
                        lease);
            }
        }

        foreach (var address in lease.TurnoutAddresses)
        {
            if (!_switchMan.IsOwnedBy(
                    address,
                    ownerId))
                return new(
                    false,
                    "turnout_authority_lost",
                    lease);
        }

        var safety =
            SensorsFree(
                lease.SafetySensors);

        if (!safety.Ok)
            return new(
                false,
                "safety_sensor_not_free",
                lease,
                BlockingSensor:
                    safety.BlockingSensor);

        return new(
            true,
            null,
            lease);
    }

    // A confirmed destination does not prove that the tail cleared the turnouts.
    // Keep this leg's authority through STOP until a known OFF, or explicit reset.
    public void ReleaseMovementLeg(DispatcherLegLeaseInfo lease)
    {
        var source = FindBlock(lease.FromBlockId);
        if (source is null || source.TrailingLoco != lease.LocoAddress)
        {
            ReleaseLeg(lease.OwnerId);
            return;
        }

        lock (_gate)
        {
            if (!_leases.ContainsKey(lease.OwnerId)) return;
            _awaitingSourceOff[lease.OwnerId] = source.SensorAddress;
        }
        // OFF may have raced registration.
        ReleaseClearedSources();
    }

    void ReleaseClearedSources()
    {
        KeyValuePair<string, ushort>[] pending;
        lock (_gate)
        {
            if (_awaitingSourceOff.Count == 0) return;
            pending = _awaitingSourceOff.ToArray();
        }
        foreach (var (owner, sensor) in pending)
            if (_runtime.TryGetSensorState(sensor, out var on) && !on)
                ReleaseLeg(owner);
    }

    public bool ReleaseLeg(string ownerId)
    {
        if (string.IsNullOrWhiteSpace(ownerId))
            return false;

        DispatcherLegLeaseInfo? lease;

        lock (_gate)
        {
            _awaitingSourceOff.Remove(ownerId);
            if (!_leases.Remove(ownerId, out lease))
                return false;
        }

        // Owner-safe target cleanup: if arrival already replaced the target
        // marker with real block occupancy, RemoveBlock refuses to remove it.
        _runtime.RemoveBlock(
            lease.ToBlockId,
            lease.TargetMarker);

        _switchMan.ReleaseOwned(
            lease.TurnoutAddresses,
            ownerId);

        ReleaseLegResources(
            lease.ToBlockId,
            ownerId,
            lease.ResourceTokens);

        var sourceBlock = FindBlock(lease.FromBlockId);
        var destinationBlock = FindBlock(lease.ToBlockId);
        bool? sourceSensorOn = sourceBlock is not null &&
            sourceBlock.SensorAddress > 0 &&
            _runtime.TryGetSensorState(sourceBlock.SensorAddress, out var sourceOn)
                ? sourceOn : null;
        bool? destinationSensorOn = destinationBlock is not null &&
            destinationBlock.SensorAddress > 0 &&
            _runtime.TryGetSensorState(destinationBlock.SensorAddress, out var destinationOn)
                ? destinationOn : null;

        _log.LogInformation(
            "Dispatcher released leg {FromBlock}->{ToBlock} for loco #{LocoAddress}, owner {OwnerId}; heldMs={HeldMs}, turnouts=[{Turnouts}], sourceSensorOn={SourceSensorOn}, destinationSensorOn={DestinationSensorOn}",
            lease.FromBlockId,
            lease.ToBlockId,
            lease.LocoAddress,
            ownerId,
            Environment.TickCount64 - lease.AcquiredAtMs,
            string.Join(",", lease.TurnoutAddresses),
            sourceSensorOn,
            destinationSensorOn);

        Changed?.Invoke(Snapshot());

        return true;
    }

    public int ReleaseScriptLeases()
    {
        string[] legOwners;
        string[] routeOwners;

        lock (_gate)
        {
            legOwners =
                _leases.Keys
                    .Where(owner =>
                        !owner.StartsWith(
                            "movement:",
                            StringComparison.Ordinal))
                    .ToArray();

            // Full-route leases currently belong to script dispatcher().
            routeOwners =
                _routeLeases.Keys
                    .ToArray();
        }

        var released =
            0;

        foreach (var owner in legOwners)
            if (ReleaseLeg(
                    owner))
                released++;

        foreach (var owner in routeOwners)
            if (ReleaseRoute(
                    owner))
                released++;

        return released;
    }

    public int ReleaseAll()
    {
        string[] legOwners;
        string[] routeOwners;

        lock (_gate)
        {
            legOwners =
                _leases.Keys.ToArray();

            routeOwners =
                _routeLeases.Keys.ToArray();
        }

        var released = 0;

        foreach (var owner in legOwners)
            if (ReleaseLeg(owner))
                released++;

        foreach (var owner in routeOwners)
            if (ReleaseRoute(owner))
                released++;

        return released;
    }
}
