using System.Text.Json;
using Jint;

namespace DCCExpressHub.Net.Web;

public sealed partial class ScriptRuntime
{
    readonly Dictionary<string, long> _flowCooldowns = new();
    readonly Dictionary<string, TaskCompletionSource<bool>> _flowDebounces = new();
    readonly System.Collections.Concurrent.ConcurrentDictionary<(bool, ushort), SemaphoreSlim> _flowOutputLocks = new();

    // Compiled Flow nodes use the existing script engine and its cancellation/pause lifetime.
    const string FlowBootstrap = """
function __flowField(value, path) {
  for (const key of path.split('.')) {
    if (value == null || !Object.prototype.hasOwnProperty.call(value, key)) return undefined;
    value = value[key];
  }
  return value;
}
function __flowPut(payload, key, value) {
  if (value == null) throw new Error('Flow state unavailable: ' + key);
  const object = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {payload};
  return {...object, [key]:value};
}
function __flowGetLoco(payload, address) {
  const loco = JSON.parse(__flowLoco(address));
  return {...__flowPut(payload, 'loco', loco), locoAddress:address};
}
function __flowRead(rule, payload) {
  if (rule.source === 'payload') return __flowField(payload, rule.field);
  const address = rule.address || (rule.source === 'speed' || rule.source === 'direction' ? payload?.locoAddress : 0);
  return __flowState(rule.source, Number(address));
}
function __flowMatches(rules, any, payload, waiting = false) {
  const test = r => {
    const actual = __flowRead(r, payload);
    if (actual == null) {
      if (waiting) return false;
      throw new Error('Flow state unavailable: ' + r.source + ' ' + (r.field || r.address));
    }
    const value = String(r.value);
    if (r.operator === 'eq') return String(actual) === value;
    if (r.operator === 'ne') return String(actual) !== value;
    const a = Number(actual), b = Number(value);
    if (!value.trim() || !Number.isFinite(a) || !Number.isFinite(b))
      throw new Error('Numeric values required for comparison.');
    switch (r.operator) {
      case 'gt': return a > b;
      case 'lt': return a < b;
      case 'gte': return a >= b;
      case 'lte': return a <= b;
      default: throw new Error('Invalid comparison.');
    }
  };
  return any ? rules.some(test) : rules.every(test);
}
async function __flowWait(rules, any, payload, stable, timeout) {
  const start = __flowNow();
  let since = null;
  for (;;) {
    const now = __flowNow();
    if (__flowMatches(rules, any, payload, true)) {
      if (since === null) since = now;
      if (now - since >= stable && (!timeout || since - start + stable <= timeout)) return true;
    } else since = null;
    if (timeout && now - start >= timeout) return false;
    await __flowPoll(timeout ? Math.min(50, timeout - (now - start)) : 50);
  }
}
""";

    void ConfigureFlow(Engine engine, Execution execution)
    {
        engine.SetValue("__flowNow", new Func<double>(() => Environment.TickCount64));
        engine.SetValue("__flowPoll", new Func<int, Task>(async ms =>
        {
            await Task.Delay(Math.Clamp(ms, 1, 50), execution.Cancellation.Token);
            await WaitRunnable(execution);
        }));
        engine.SetValue("__flowState", new Func<string, int, object?>(ReadFlowState));
        engine.SetValue("__flowLocoMatches", new Func<double, string, int, int, bool>(MatchesFlowLoco));
        engine.SetValue("__flowSignalMatches", new Func<int, int, string, bool>(_layout.MatchesSignalState));
        engine.SetValue("__flowBlockMatches", new Func<int, string, int, bool>(_layout.MatchesBlockState));
        engine.SetValue("__flowTurnoutMatches", new Func<int, int, bool, int, bool, bool>(_layout.MatchesTurnoutState));
        engine.SetValue("__flowLoco", new Func<int, string>(FlowLoco));
        engine.SetValue("__flowGate", new Func<string, int, bool, Task<bool>>(
            (key, ms, debounce) => FlowGate(execution, key, ms, debounce)));
        engine.SetValue("__flowWaitSensor", new Func<int, bool, bool, int, int, Task<bool>>(
            (address, state, next, stable, timeout) => FlowWaitSensor(execution, address, state, next, stable, timeout)));
        engine.SetValue("__flowOutput", new Func<string, int, string, bool, int, Task>(
            (kind, address, mode, state, duration) => FlowOutput(execution, kind, address, mode, state, duration)));
    }

    object? ReadFlowState(string source, int address)
    {
        if (source == "power") return _hubState.TrackPower;
        if (address is < 1 or > 65535) throw new ArgumentOutOfRangeException(nameof(address));
        var id = (ushort)address;
        switch (source)
        {
            case "sensor": return _layout.TryGetSensorState(id, out var on) ? on : null;
            case "turnout": return _layout.TryGetTurnoutClosed(id, out var closed) ? closed : null;
            case "accessory": return _layout.TryGetBasicAccessoryState(id, out var active) ? active : null;
            case "vpin": return _layout.TryGetVPinState(id, out var pin) ? pin : null;
            case "aspect": return _layout.TryGetExtendedAccessoryState(id, out var aspect) ? aspect : null;
            case "signal": return GetSignalState(id) is { Length: > 0 } label ? label : null;
            case "block":
            case "blockLoco":
            case "blockTarget":
                var block = FindBlock(id) ?? throw new InvalidOperationException("block_not_found:" + id);
                if (source == "blockLoco") return block.LocoAddress;
                if (source == "blockTarget") return block.TargetLocoAddress;
                return block.LocoAddress > 0 || !string.IsNullOrEmpty(block.LocoId);
            case "speed": return _hubState.Locos.GetValueOrDefault(id)?.Speed;
            case "direction": return _hubState.Locos.TryGetValue(id, out var loco)
                ? (loco.Forward ? "forward" : "reverse") : null;
            default: throw new InvalidOperationException("Unknown Flow source: " + source);
        }
    }

    bool MatchesFlowLoco(double source, string condition, int function, int bindingId)
    {
        if (!double.IsInteger(source) || source is < 1 or > 10239 ||
            !_hubState.Locos.TryGetValue((int)source, out var loco)) return false;

        // Like getLoco, use DCC speed and decoder direction, even at speed zero.
        switch (condition)
        {
            case "stopped": return loco.Speed == 0;
            case "moving": return loco.Speed > 0;
            case "forward": return loco.Forward;
            case "reverse": return !loco.Forward;
            case "functionOn":
            case "functionOff":
                if (bindingId > 0)
                    function = FunctionBindings(loco.Address, requireUnique: true).GetValueOrDefault(bindingId, -1);
                if (bindingId < 0 || function is < 0 or > 28 || (loco.KnownFunctionsMask & (1u << function)) == 0)
                    return false;
                return ((loco.FunctionsMask & (1u << function)) != 0) == (condition == "functionOn");
            default: return false;
        }
    }

    string FlowLoco(int address)
    {
        if (address is < 1 or > 10239) throw new InvalidOperationException("Missing locomotive address.");
        var live = _hubState.Locos.GetValueOrDefault(address);
        var path = Path.Combine(_env.ConfigRootPath, "locos.json");
        using var config = File.Exists(path) ? JsonDocument.Parse(File.ReadAllText(path)) : null;
        var item = config?.RootElement.EnumerateArray().FirstOrDefault(x =>
            x.TryGetProperty("address", out var a) && a.TryGetInt32(out var id) && id == address) ?? default;
        if (item.ValueKind == JsonValueKind.Undefined && live == null)
            throw new InvalidOperationException("Unknown locomotive: " + address);
        JsonElement? Field(string key) => item.ValueKind == JsonValueKind.Object && item.TryGetProperty(key, out var v) ? v : null;
        int Length(string key) => Field(key) is JsonElement value && value.ValueKind == JsonValueKind.Number &&
            value.TryGetInt32(out var length) ? length : 0;
        return JsonSerializer.Serialize(new {
            address, name = Field("name"), trainType = Field("trainType"),
            lengthMm = Length("locomotiveLengthMm") + Length("wagonsLengthMm"),
            speed = live?.Speed, direction = live == null ? null : live.Forward ? "forward" : "reverse",
            functionsMask = live?.FunctionsMask
        });
    }

    async Task<bool> FlowGate(Execution execution, string key, int duration, bool debounce)
    {
        var ms = Math.Clamp(duration, 1, 600000);
        if (!debounce)
        {
            lock (_flowCooldowns)
            {
                var now = Environment.TickCount64;
                if (_flowCooldowns.GetValueOrDefault(key) > now) return false;
                if (_flowCooldowns.Count >= 256)
                    foreach (var expired in _flowCooldowns.Where(p => p.Value <= now).Select(p => p.Key).ToArray())
                        _flowCooldowns.Remove(expired);
                _flowCooldowns[key] = now + ms;
                return true;
            }
        }
        var pending = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_flowDebounces)
        {
            if (_flowDebounces.TryGetValue(key, out var old)) old.TrySetResult(false);
            _flowDebounces[key] = pending;
        }
        try
        {
            try { return await pending.Task.WaitAsync(TimeSpan.FromMilliseconds(ms), execution.Cancellation.Token); }
            catch (TimeoutException)
            {
                await WaitRunnable(execution);
                lock (_flowDebounces) return _flowDebounces.GetValueOrDefault(key) == pending;
            }
        }
        finally
        {
            lock (_flowDebounces)
                if (_flowDebounces.GetValueOrDefault(key) == pending) _flowDebounces.Remove(key);
        }
    }

    async Task<bool> FlowWaitSensor(Execution execution, int address, bool state, bool next, int stable, int timeout)
    {
        if (address is < 1 or > 65535) throw new ArgumentOutOfRangeException(nameof(address));
        var token = execution.Cancellation.Token;
        var started = Environment.TickCount64;
        long since = -1;
        var gate = new object();
        var hit = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        void Observe(bool value)
        {
            if (value != state) since = -1;
            else if (since < 0)
            {
                since = Environment.TickCount64;
                if (stable == 0) hit.TrySetResult(timeout == 0 || since - started <= timeout);
            }
        }
        void Changed(string type, object data)
        {
            if (type != "sensorChanged") return;
            var e = JsonSerializer.SerializeToElement(data);
            if (e.GetProperty("address").GetInt32() != address) return;
            lock (gate) Observe(e.GetProperty("on").GetBoolean());
        }
        _layout.Changed += Changed;
        try
        {
            lock (gate)
                if (!next && _layout.TryGetSensorState((ushort)address, out var value)) Observe(value);
            while (true)
            {
                await WaitRunnable(execution);
                if (hit.Task.IsCompleted) return await hit.Task;
                var now = Environment.TickCount64;
                lock (gate)
                    if (since >= 0 && now - since >= stable && (timeout == 0 || since - started + stable <= timeout) &&
                        _layout.TryGetSensorState((ushort)address, out var current) && current == state) return true;
                if (timeout > 0 && now - started >= timeout) return false;
                await Task.WhenAny(hit.Task, Task.Delay(20, token));
                token.ThrowIfCancellationRequested();
            }
        }
        finally { _layout.Changed -= Changed; }
    }

    void CheckFlowOutput(ushort address, bool extended, bool vpin)
    {
        if (!_switchMan.CanOperate(address, null, out _))
            throw new InvalidOperationException("turnout_locked:" + address);
        if (_signalAutomation?.Controls(address, extended, vpin) == true)
            throw new InvalidOperationException("signal_automated:" + address);
    }

    async Task FlowOutput(Execution execution, string kind, int address, string mode, bool state, int duration)
    {
        var pin = kind == "setVpin";
        if (address < 1 || address > (pin ? 32767 : 2048)) throw new ArgumentOutOfRangeException(nameof(address));
        var id = (ushort)address;
        var token = execution.Cancellation.Token;
        var gate = _flowOutputLocks.GetOrAdd((pin, id), _ => new SemaphoreSlim(1, 1));
        async Task Write(bool active, CancellationToken ct)
        {
            CheckFlowOutput(id, false, pin);
            var ok = pin ? await _commandCenter.SetVPinAsync(id, active, ct)
                : await _commandCenter.SetAccessoryAsync(id, active, ct);
            if (!ok) throw new InvalidOperationException("output_failed:" + address);
            if (pin) _layout.SetVPin(id, active);
            else _layout.SetAccessory(id, active);
        }
        await gate.WaitAsync(token);
        try
        {
            await WaitRunnable(execution);
            if (mode == "toggle")
            {
                if (ReadFlowState(pin ? "vpin" : "accessory", id) is not bool current)
                    throw new InvalidOperationException("Unknown output state: " + address);
                await Write(!current, token);
                return;
            }
            await Write(state, token);
            if (mode != "pulse") return;
            try { await Task.Delay(Math.Clamp(duration, 1, 600000), token); }
            finally
            {
                using var cleanup = new CancellationTokenSource(TimeSpan.FromSeconds(3));
                await Write(!state, cleanup.Token);
            }
        }
        finally { gate.Release(); }
    }
}
