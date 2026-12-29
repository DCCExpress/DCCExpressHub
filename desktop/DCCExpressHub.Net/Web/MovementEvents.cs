using System.Text.Json;

namespace DCCExpressHub.Net.Web;

internal sealed record MovementEventAction(string Event, string Scope, int BindingId, string Kind,
    int DelayMs, int PulseMs, int Function = -1, string? FunctionName = null,
    string? AudioName = null, bool AudioWaitForEnd = false)
{
    [System.Text.Json.Serialization.JsonIgnore]
    public string? BindingWarning { get; init; }
}

public sealed record MovementEventProgress(string Trigger, string Kind, int Function, string? Name, int Seconds);
public sealed record SkippedBindingStep(int BindingId, string Trigger, int Step);
public sealed record MovementWarning(int Address, string Code, string Detail,
    SkippedBindingStep[]? Steps, string? LocoName, string? MovementName);

// Shared across route alternatives. Sampling is independent of function and brake commands.
internal sealed class MovementEventMonitor(string movementName, JsonElement loco)
{
    public string? MovementName { get; } = movementName?.Trim();
    public string? LocoName { get; } = loco.TryGetProperty("name", out var name) &&
        name.ValueKind == JsonValueKind.String ? name.GetString()?.Trim() : null;
    sealed record Current(MovementEventAction Action, long Until);
    volatile Current? current;

    public void Show(MovementEventAction action, int durationMs) =>
        current = new(action, Environment.TickCount64 + durationMs);

    public void Clear() => current = null;

    public MovementEventProgress? Read()
    {
        if (current is not { } item) return null;
        var a = item.Action;
        int seconds = (int)Math.Max(0, (item.Until - Environment.TickCount64 + 999) / 1000);
        return new(a.Event, a.Kind, a.Function, a.FunctionName, seconds);
    }
}

public sealed partial class MovementRuntime
{
    internal Func<bool>? HasAudioPlayer { get; set; }
    public event Action<MovementWarning>? MovementEventWarning;

    internal void WarnSkippedBindings(int address, MovementEventAction[] actions, MovementEventMonitor? monitor)
    {
        // The editor numbers all rows within each event tab, including audio and delays.
        var skipped = actions.GroupBy(a => a.Event)
            .SelectMany(tab => tab.Select((action, index) => (action, step: index + 1)))
            .Where(row => row.action.BindingWarning != null);
        foreach (var group in skipped.GroupBy(row => row.action.BindingWarning!))
        {
            var steps = group.Select(row => new SkippedBindingStep(
                row.action.BindingId, row.action.Event, row.step)).ToArray();
            var ids = steps.Select(row => row.BindingId).Distinct().Select(id => $"#{id}");
            MovementEventWarning?.Invoke(new(address, group.Key, string.Join(", ", ids), steps,
                monitor?.LocoName, monitor?.MovementName));
        }
    }

    internal MovementEventAction[] BindEvents(JsonElement route, JsonElement loco)
    {
        if (!route.TryGetProperty("eventActions", out var raw)) return [];
        return BindEventActions(raw, loco);
    }

    internal MovementEventAction[] BindEventActions(JsonElement raw, JsonElement loco)
    {
        MovementEventAction[]? actions;
        try { actions = raw.Deserialize<MovementEventAction[]>(JsonSerializerOptions.Web); }
        catch (JsonException) { throw new InvalidOperationException("movement_event_invalid"); }
        if (actions == null || actions.Length > 64) throw new InvalidOperationException("movement_event_invalid");
        if (actions.Length == 0) return [];
        loco.TryGetProperty("functions", out var functions);
        return actions.Select(a =>
        {
            if (a == null || a.Event is not ("started" or "finished" or "arrived" or "beforeDeparture" or "departing" or "departed" or "passing")
                || a.Kind is not ("on" or "off" or "pulse" or "playAudio" or "delay") || a.DelayMs is < 0 or > 600000
                || a.Kind == "delay" && a.DelayMs == 0
                || a.Kind == "pulse" && a.PulseMs is < 1 or > 600000 || string.IsNullOrEmpty(a.Scope))
                throw new InvalidOperationException("movement_event_invalid");
            if (a.Kind == "delay")
                return a with { Function = -1, FunctionName = null };
            if (a.Kind == "playAudio")
            {
                var path = a.AudioName;
                if (string.IsNullOrWhiteSpace(path) || !path.StartsWith("/sd/", StringComparison.Ordinal) ||
                    path.IndexOfAny(['\\', '?', '#', '%', ':', '\0']) >= 0 ||
                    path.Split('/').Skip(2).Any(part => part is "" or "." or "..") ||
                    Path.GetExtension(path).ToLowerInvariant() is not (".mp3" or ".wav" or ".ogg" or ".flac" or ".m4a" or ".aac"))
                    throw new InvalidOperationException("movement_event_audio_missing");
                return a with { Function = -1, FunctionName = Path.GetFileName(path) };
            }
            if (a.BindingId <= 0) throw new InvalidOperationException("movement_event_binding");
            var matches = functions.ValueKind == JsonValueKind.Array
                ? functions.EnumerateArray().Where(f => f.TryGetProperty("bindingId", out var id)
                    && id.ValueKind == JsonValueKind.Number && id.GetInt32() == a.BindingId).ToArray()
                : Array.Empty<JsonElement>();
            MovementEventAction Skip(string reason) => a with { Function = -1, FunctionName = null, BindingWarning = reason };
            if (matches.Length == 0) return Skip("movement_binding_skipped");
            if (matches.Length > 1) return Skip("movement_binding_ambiguous");
            if (!matches[0].TryGetProperty("number", out var n) || n.ValueKind != JsonValueKind.Number
                || !n.TryGetInt32(out var fn) || fn is < 0 or > 28)
                return Skip("movement_binding_unsupported");
            var name = matches[0].TryGetProperty("name", out var label) && label.ValueKind == JsonValueKind.String
                ? label.GetString()?.Trim() : null;
            return a with { Function = fn, FunctionName = name };
        }).ToArray();
    }

    internal async Task PlayEvents(MovementEventAction[] actions, int address, string trigger,
        string? place, bool endpoint, CancellationToken token, MovementEventMonitor? monitor)
    {
        foreach (var a in actions)
        {
            if (a.Event != trigger || !(a.Scope == "all" || a.Scope == place ||
                a.Scope == (endpoint ? "ends" : "stops") && trigger != "passing")) continue;
            token.ThrowIfCancellationRequested();
            if (_hubState.EmergencyStop || !_hubState.TrackPower)
                throw new InvalidOperationException(_hubState.EmergencyStop ? "emergency_stop_active" : "track_power_off");
            async Task Send(bool on, CancellationToken ct)
            {
                if (!await _commandCenter.SetLocoFunctionAsync(address, a.Function, on, ct))
                    throw new InvalidOperationException("movement_function_command_failed");
                ApplyFunctionState(address, true, a.Function, on);
            }
            monitor?.Show(a, 0);
            try
            {
                if (a.Kind == "playAudio")
                {
                    // A valid SD path can disappear or be restored between trips.
                    void Warn(string reason) => MovementEventWarning?.Invoke(new(address, reason, a.FunctionName!,
                        null, monitor?.LocoName, monitor?.MovementName));
                    if (!File.Exists(Path.Combine(_env.ContentRootPath, a.AudioName![1..])))
                        Warn("movement_audio_file_missing");
                    else if (AudioRequested == null || HasAudioPlayer?.Invoke() == false)
                        Warn("movement_audio_no_player");
                    else if (!await RequestAudio("event-" + address, a.AudioName!, a.AudioWaitForEnd, token))
                    {
                        token.ThrowIfCancellationRequested();
                        Warn(HasAudioPlayer?.Invoke() == false
                            ? "movement_audio_no_player" : "movement_audio_failed");
                    }
                }
                else if (a.Function >= 0 && (a.Kind is "on" or "off")) await Send(a.Kind == "on", token);
                else if (a.Function >= 0 && a.Kind == "pulse")
                {
                    try
                    {
                        await Send(true, token);
                        monitor?.Show(a, a.PulseMs + a.DelayMs);
                        await Task.Delay(a.PulseMs, token);
                    }
                    finally { await Send(false, CancellationToken.None); }
                }
                // Let the function take effect before the next row or departure.
                if (a.DelayMs > 0)
                {
                    monitor?.Show(a, a.DelayMs);
                    await Task.Delay(a.DelayMs, token);
                }
            }
            finally { monitor?.Clear(); }
        }
    }

    // Only the traversal loop writes this queue. Never await a horn while rolling.
    void QueueRollingEvent(Execution run, string trigger, string place, bool endpoint)
    {
        var actions = run.Page.EventActions;
        if (!actions.Any(a => a.Event == trigger)) return;
        var token = (run.EventLifetime ??= CancellationTokenSource.CreateLinkedTokenSource(run.Cancellation.Token)).Token;
        var previous = run.EventTail;
        run.EventTail = Task.Run(async () =>
        {
            await previous;
            await PlayEvents(actions, run.LocoAddress, trigger, place, endpoint, token, run.Page.EventMonitor);
        });
    }

    static async Task EndRollingEvents(Execution run)
    {
        if (run.EventLifetime is not { } lifetime) return;
        run.EventLifetime = null;
        lifetime.Cancel();
        try { await run.EventTail; }
        catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
        finally { lifetime.Dispose(); run.EventTail = Task.CompletedTask; }
    }
}
