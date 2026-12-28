using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using DCCExpressHub.Net.CommandCenter;

namespace DCCExpressHub.Net.Web;

public sealed class LocomotiveConfigApi
{
    readonly AppPaths _paths;
    readonly LocoCounterRuntime _counters;
    readonly ConfiguredCommandCenter _configuredCommandCenter;
    readonly LocoStorageCoordinator _locoStorage;
    readonly WsRuntimeCoordinator _locoSyncRuntime;

    public LocomotiveConfigApi(
        AppPaths paths,
        LocoCounterRuntime counters,
        ConfiguredCommandCenter configuredCommandCenter,
        LocoStorageCoordinator locoStorage,
        WsRuntimeCoordinator locoSyncRuntime)
    {
        _paths = paths;
        _counters = counters;
        _configuredCommandCenter =
            configuredCommandCenter;
        _locoStorage = locoStorage;
        _locoSyncRuntime = locoSyncRuntime;
    }

    string ConfigFile(
        string name) =>
        Path.Combine(
            _paths.ConfigRootPath,
            name);

    // Decoder CV profiles are independent of locomotive calibration and
    // physical sensor runtime state. A DCC address is a filename key, not
    // a verified hardware serial number.
    string DecoderProfilesRoot =>
        Path.Combine(_paths.ConfigRootPath, "profiles");

    public async Task<HubApiResponse> GetDecoderProfilesAsync(
        CancellationToken ct = default)
    {
        Directory.CreateDirectory(DecoderProfilesRoot);
        var result = new List<JsonNode>();
        foreach (var path in Directory.EnumerateFiles(
                     DecoderProfilesRoot, "loco-*.json"))
        {
            try
            {
                var profile = JsonNode.Parse(
                    await File.ReadAllTextAsync(path, ct));
                if (profile is JsonObject item)
                    result.Add(item);
            }
            catch (JsonException)
            {
                // Do not let one invalid profile prevent other profiles loading.
            }
        }
        return HubApiResponse.Text(
            JsonSerializer.Serialize(result), "application/json");
    }

    public async Task<HubApiResponse> SaveDecoderProfileAsync(
        Stream input, CancellationToken ct)
    {
        JsonObject? profile;
        try
        {
            profile = await JsonNode.ParseAsync(input,
                cancellationToken: ct) as JsonObject;
        }
        catch (JsonException)
        {
            return HubApiResponse.Error(400,
                new { ok = false, message = "Invalid decoder profile" });
        }

        var address = 0;
        try { address = profile?["address"]?.GetValue<int>() ?? 0; }
        catch (InvalidOperationException) { }
        if (address is < 1 or > 10239 ||
            profile?["cvValues"] is not JsonObject values ||
            values.Count == 0 ||
            values.Count > 1024)
            return HubApiResponse.Error(400,
                new { ok = false, message = "Invalid address or CV values" });

        foreach (var entry in values)
        {
            if (!int.TryParse(entry.Key, out var cv) ||
                cv is < 1 or > 1024 ||
                entry.Value is not JsonValue value ||
                !value.TryGetValue<int>(out var number) ||
                number is < 0 or > 255)
                return HubApiResponse.Error(400,
                    new { ok = false, message = "Invalid CV byte" });
        }

        Directory.CreateDirectory(DecoderProfilesRoot);
        var path = Path.Combine(DecoderProfilesRoot,
            $"loco-{address}.json");
        var temp = path + ".tmp";
        var data = profile!.ToJsonString(
            new JsonSerializerOptions { WriteIndented = true });
        await File.WriteAllTextAsync(temp, data, ct);
        File.Move(temp, path, true);
        return HubApiResponse.Ok(new { ok = true, address });
    }

    public async Task<HubApiResponse> GetCountersAsync(
        CancellationToken cancellationToken = default)
    {
        var path =
            Path.Combine(
                _paths.StateRootPath,
                "loco-counters.json");

        return HubApiResponse.Text(
            File.Exists(path)
                ? await File.ReadAllTextAsync(
                    path,
                    cancellationToken)
                : "{\"version\":1,\"items\":[]}",
            "application/json");
    }

    public async Task<HubApiResponse> SaveCountersAsync(
        Stream input,
        CancellationToken cancellationToken)
    {
        JsonObject document;

        try
        {
            document =
                await JsonNode.ParseAsync(
                    input,
                    cancellationToken:
                        cancellationToken) as
                JsonObject ??
                throw new JsonException();
        }
        catch
        {
            return HubApiResponse.Error(
                400,
                new
                {
                    ok = false,
                    message =
                        "Invalid locomotive counter state"
                });
        }

        if (
            document["items"] is not
                JsonArray
        )
        {
            return HubApiResponse.Error(
                400,
                new
                {
                    ok = false,
                    message =
                        "Invalid locomotive counter state"
                });
        }

        Directory.CreateDirectory(
            _paths.StateRootPath);

        var path =
            Path.Combine(
                _paths.StateRootPath,
                "loco-counters.json");

        var temp =
            path + ".tmp";

        await File.WriteAllTextAsync(
            temp,
            document.ToJsonString(
                new JsonSerializerOptions
                {
                    WriteIndented = true
                }),
            cancellationToken);

        File.Move(
            temp,
            path,
            true);

        if (
            !_counters.ReloadConfiguration(
                false)
        )
        {
            return HubApiResponse.Error(
                500,
                new
                {
                    ok = false,
                    message =
                        "Counter state committed but runtime reload failed"
                });
        }

        return HubApiResponse.Ok(
            new
            {
                ok = true
            });
    }

    public async Task<HubApiResponse> GetLocosAsync(
        CancellationToken cancellationToken = default)
    {
        var path =
            ConfigFile(
                "locos.json");

        return HubApiResponse.Text(
            File.Exists(path)
                ? await File.ReadAllTextAsync(
                    path,
                    cancellationToken)
                : "[]",
            "application/json");
    }

    public async Task<HubApiResponse> SaveLocosAsync(
        Stream input,
        CancellationToken cancellationToken)
    {
        JsonArray incoming;

        try
        {
            incoming =
                await JsonNode.ParseAsync(
                    input,
                    cancellationToken:
                        cancellationToken) as
                JsonArray ??
                throw new JsonException();
        }
        catch
        {
            return HubApiResponse.Error(
                400,
                new
                {
                    ok = false,
                    message =
                        "Expected locomotive JSON array"
                });
        }

        // The editor may select a calibration route, but only an approved
        // server-side trial may grant automatic braking authority.
        foreach (var entry in incoming.OfType<JsonObject>())
            if (entry["precisionBraking"] is JsonObject profile)
            {
                profile.Remove("validated");
                profile.Remove("trials");
            }

        var normalizedBody =
            await _locoStorage.ExecuteAsync(
                async () =>
                {
                    var path =
                        ConfigFile(
                            "locos.json");

                    if (File.Exists(path))
                    {
                        try
                        {
                            var existing =
                                JsonNode.Parse(
                                    await File.ReadAllTextAsync(
                                        path,
                                        cancellationToken)) as
                                    JsonArray;

                            if (existing is not null)
                            {
                                // Speed Calibration results belong to its own
                                // runtime and remain authoritative on every
                                // ordinary locomotive editor Save.
                                var calibrationById =
                                    new Dictionary<string, JsonNode?>(
                                        StringComparer.Ordinal);

                                // Precision Braking route is edited independently
                                // by the dialog. Trials are written by the
                                // braking runtime, so ordinary Save must not
                                // accidentally erase measured results.
                                var previousLocos = new Dictionary<string, JsonObject>(StringComparer.Ordinal);
                                var precisionById =
                                    new Dictionary<string, JsonObject>(
                                        StringComparer.Ordinal);

                                foreach (var node in existing)
                                {
                                    if (node is not JsonObject loco)
                                        continue;

                                    var id = loco["id"]?.GetValue<string>();
                                    if (string.IsNullOrWhiteSpace(id))
                                        continue;

                                    if (loco["calibration"] is JsonNode calibration)
                                        calibrationById[id] = calibration.DeepClone();

                                    if (loco["precisionBraking"] is JsonObject braking)
                                    {
                                        previousLocos[id] = loco;
                                        precisionById[id] = (JsonObject)braking.DeepClone();
                                    }
                                }

                                foreach (var node in incoming)
                                {
                                    if (node is not JsonObject loco)
                                        continue;

                                    var id = loco["id"]?.GetValue<string>();
                                    if (string.IsNullOrWhiteSpace(id))
                                        continue;

                                    if (calibrationById.TryGetValue(id, out var calibration)
                                        && calibration is not null)
                                    {
                                        loco["calibration"] = calibration.DeepClone();
                                    }

                                    if (!precisionById.TryGetValue(id, out var stored))
                                        continue;

                                    var previous = previousLocos[id];
                                    foreach (var key in new[] { "address", "locomotiveLengthMm", "wagonsLengthMm",
                                        "trainConsistMode", "entireTrainDetectable", "invert", "trainDetectionOffsetMm" })
                                        if (previous[key]?.ToString() != loco[key]?.ToString())
                                            stored["validated"] = false;

                                    if (loco["precisionBraking"] is not JsonObject updated)
                                    {
                                        // Older clients omit this optional
                                        // section; never delete the saved route.
                                        loco["precisionBraking"] = stored.DeepClone();
                                        continue;
                                    }

                                    // The selected routeRef (including direction)
                                    // comes from the incoming editor. Measurements
                                    // are always preserved from the current disk
                                    // state, even if the editor was opened before
                                    // the latest trial was recorded.
                                    foreach (var entry in stored)
                                    {
                                        // Both measured trials AND their operator validation
                                        // are runtime-owned. A stale editor copy must never
                                        // accidentally revoke or fabricate a certified profile.
                                        if (entry.Key is "trials" or "validated" ||
                                            !updated.ContainsKey(entry.Key))
                                            updated[entry.Key] = entry.Value?.DeepClone();
                                    }
                                }

                            }
                        }
                        catch
                        {
                            // Keep normal locomotive editing usable if an old
                            // file cannot be merged. The incoming document is
                            // already validated.
                        }
                    }

                    var body =
                        incoming.ToJsonString(
                            new JsonSerializerOptions
                            {
                                WriteIndented =
                                    false
                            });

                    var temp =
                        path + ".tmp";

                    await File.WriteAllTextAsync(
                        temp,
                        body,
                        cancellationToken);

                    File.Move(
                        temp,
                        path,
                        true);

                    return body;
                },
                cancellationToken);

        if (
            !_configuredCommandCenter
                .ReloadLocomotiveConfiguration()
        )
        {
            return HubApiResponse.Error(
                500,
                new
                {
                    ok = false,
                    message =
                        "Locomotive configuration committed but runtime reload failed"
                });
        }

        _counters.ReloadConfiguration(
            true);
        _locoSyncRuntime.RefreshLocomotives();

        return HubApiResponse.Ok(
            new
            {
                ok = true,
                bytes =
                    Encoding.UTF8.GetByteCount(
                        normalizedBody)
            });
    }

    public async Task<HubApiResponse> GetFunctionBindingsAsync(
        CancellationToken cancellationToken = default)
    {
        var path =
            ConfigFile(
                "function-bindings.json");

        return HubApiResponse.Text(
            File.Exists(path)
                ? await File.ReadAllTextAsync(
                    path,
                    cancellationToken)
                : "[]",
            "application/json");
    }

    public async Task<HubApiResponse> SaveFunctionBindingsAsync(
        Stream input,
        CancellationToken cancellationToken)
    {
        string body;

        using (
            var reader =
                new StreamReader(
                    input,
                    Encoding.UTF8,
                    true,
                    leaveOpen:
                        true)
        )
        {
            body =
                await reader.ReadToEndAsync(
                    cancellationToken);
        }

        try
        {
            using var document =
                JsonDocument.Parse(
                    body);

            if (
                document.RootElement.ValueKind !=
                    JsonValueKind.Array
            )
            {
                return InvalidFunctionBindings();
            }

            var usedNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var usedIds =
                new HashSet<int>();

            foreach (
                var item in
                    document.RootElement
                        .EnumerateArray()
            )
            {
                if (
                    item.ValueKind !=
                        JsonValueKind.Object ||
                    !item.TryGetProperty(
                        "id",
                        out var idElement) ||
                    !idElement.TryGetInt32(
                        out var id) ||
                    id is <= 0 or > 65535 ||
                    !usedIds.Add(
                        id) ||
                    !item.TryGetProperty(
                        "name",
                        out var nameElement) ||
                    nameElement.ValueKind !=
                        JsonValueKind.String ||
                    string.IsNullOrWhiteSpace(
                        nameElement.GetString())
                )
                {
                    return HubApiResponse.Error(
                        400,
                        new
                        {
                            ok = false,
                            message =
                                "Function bindings require unique positive numeric id and non-empty name"
                        });
                }
                if (!usedNames.Add(nameElement.GetString()!.Trim().Normalize()))
                    return HubApiResponse.Error(400, new { ok = false, message = "duplicate_function_binding_name" });
            }
        }
        catch
        {
            return InvalidFunctionBindings();
        }

        var path =
            ConfigFile(
                "function-bindings.json");

        var temp =
            path + ".tmp";

        await File.WriteAllTextAsync(
            temp,
            body,
            cancellationToken);

        File.Move(
            temp,
            path,
            true);

        return HubApiResponse.Ok(
            new
            {
                ok = true,
                bytes =
                    Encoding.UTF8.GetByteCount(
                        body)
            });
    }

    static HubApiResponse InvalidFunctionBindings() =>
        HubApiResponse.Error(
            400,
            new
            {
                ok = false,
                message =
                    "Expected function binding JSON array"
            });
}
