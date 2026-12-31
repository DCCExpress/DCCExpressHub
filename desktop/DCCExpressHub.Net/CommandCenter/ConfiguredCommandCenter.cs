using System.Text.Json;
using DCCExpressHub.Net.Web;

namespace DCCExpressHub.Net.CommandCenter;

/// <summary>
/// Logical Hub-facing wrapper. Locomotive directions are logical here;
/// the wrapped command center continues to speak physical direction.
/// </summary>
public sealed class ConfiguredCommandCenter : ICommandCenter
{
    private readonly ICommandCenter _inner;
    private readonly ILogger<ConfiguredCommandCenter> _log;
    private readonly object _gate=new();
    private HashSet<int> _inverted=[];
    private Dictionary<int,int> _maxima = new();
    public int LimitSpeed(int address, int speed)
    {
        lock (_gate) return Math.Clamp(speed, 0, _maxima.GetValueOrDefault(address,126));
    }
    private string _locosPath="";

    public ConfiguredCommandCenter(ICommandCenter inner,AppPaths env,ILogger<ConfiguredCommandCenter> log)
    {
        _inner=inner;_log=log;
        _locosPath=Path.Combine(env.ConfigRootPath,"locos.json");

        _inner.RawInfo+=x=>RawInfo?.Invoke(x);
        _inner.StationInfoChanged+=x=>StationInfoChanged?.Invoke(x);
        _inner.TrackConfigurationChanged+=x=>TrackConfigurationChanged?.Invoke(x);
        _inner.CurrentTelemetryChanged+=x=>CurrentTelemetryChanged?.Invoke(x);
        _inner.TripTelemetryChanged+=x=>TripTelemetryChanged?.Invoke(x);
        _inner.PowerFeedbackChanged+=x=>PowerFeedbackChanged?.Invoke(x);
        _inner.ConnectionChanged+=x=>ConnectionChanged?.Invoke(x);
        _inner.SensorFeedbackChanged+=(address,on)=>SensorFeedbackChanged?.Invoke(address,on);
        _inner.AccessoryFeedbackChanged+=(address,active)=>AccessoryFeedbackChanged?.Invoke(address,active);
        _inner.LocoFeedbackChanged += x =>
        {
            var inverted = LocomotiveDirectionInverted(x.Address);
            var logicalForward = MapDirection(x.Address, x.Forward);

            _log.LogInformation(
                "Loco direction RX #{Address}: physical={PhysicalDirection} invert={Invert} logical={LogicalDirection} speed={Speed}",
                x.Address,
                x.Forward ? "forward" : "reverse",
                inverted,
                logicalForward ? "forward" : "reverse",
                x.Speed);

            LocoFeedbackChanged?.Invoke(
                x with
                {
                    Forward = logicalForward
                });
        };
    }

    public bool ReloadLocomotiveConfiguration()
    {
        if(!File.Exists(_locosPath))
        {
            lock(_gate){ _inverted=[]; _maxima=[]; }
            _log.LogInformation("Locomotive direction config: no locos.json; inversion disabled");
            return true;
        }
        try
        {
            using var doc=JsonDocument.Parse(File.ReadAllText(_locosPath));
            if(doc.RootElement.ValueKind!=JsonValueKind.Array)return false;
            var next=new HashSet<int>();
            var maxima=new Dictionary<int,int>();
            foreach(var item in doc.RootElement.EnumerateArray())
            {
                if(item.ValueKind!=JsonValueKind.Object)continue;
                int address=item.TryGetProperty("address",out var a)&&a.TryGetInt32(out var av)?av:0;
                if(address>0 && item.TryGetProperty("maxSpeed", out var limit) && limit.ValueKind != JsonValueKind.Null)
                    maxima[address] = limit.ValueKind == JsonValueKind.Number && limit.TryGetInt32(out var max) ? Math.Clamp(max,0,126) : 0;
                bool invert=item.TryGetProperty("invert",out var i)&&i.ValueKind==JsonValueKind.True;
                if(address>0&&address<=10239&&invert)next.Add(address);
            }
            lock(_gate){ _inverted=next; _maxima=maxima; }
            _log.LogInformation("Locomotive direction config reloaded: {Count} inverted locomotive(s)",next.Count);
            return true;
        }
        catch(Exception ex){_log.LogWarning(ex,"Locomotive direction config: invalid {Path}",_locosPath);return false;}
    }

    public bool LocomotiveDirectionInverted(int address){lock(_gate)return _inverted.Contains(address);}
    private bool MapDirection(int address,bool forward)=>LocomotiveDirectionInverted(address)?!forward:forward;

    public Z21RuntimeDiagnostics? GetZ21Diagnostics() =>
        _inner is RocoZ21CommandCenter z21
            ? z21.Diagnostics
            : null;

    public LocoNetRuntimeDiagnostics? GetLocoNetDiagnostics() =>
        _inner is YaMoRcZ21CommandCenter yamorc
            ? yamorc.LocoNetDiagnostics
            : null;

    public LocoNetSerialRuntimeDiagnostics? GetLocoNetSerialDiagnostics() =>
        _inner is LocoNetCommandCenter loconet
            ? loconet.SerialDiagnostics
            : null;

    public string? LocoNetProfile => (_inner as LocoNetCommandCenter)?.Profile;
    public Yd7010Reading? StationReading => (_inner as LocoNetCommandCenter)?.StationReading;

    public LocoNetStandardTelemetrySnapshot? GetLocoNetStandardTelemetry() =>
        _inner is LocoNetCommandCenter loconet
            ? loconet.StandardTelemetry
            : null;

    public Task<LocoNetConnectionTestResult?> TestLocoNetConnectionAsync(
        string? hostOverride = null,
        CancellationToken ct = default) =>
        _inner is YaMoRcZ21CommandCenter yamorc
            ? TestYaMoRcLocoNetConnectionAsync(
                yamorc,
                hostOverride,
                ct)
            : Task.FromResult<LocoNetConnectionTestResult?>(
                null);

    private static async Task<LocoNetConnectionTestResult?> TestYaMoRcLocoNetConnectionAsync(
        YaMoRcZ21CommandCenter yamorc,
        string? hostOverride,
        CancellationToken ct) =>
        await yamorc.TestLocoNetConnectionAsync(
            hostOverride,
            ct);

    public void SetCommandIntervalMs(int intervalMs)
    {
        if (_inner is DccExCommandCenter dccEx)
            dccEx.SetCommandIntervalMs(intervalMs);
    }

    public bool SetRBusOffset(int offset) =>
        _inner is RocoZ21CommandCenter z21 &&
        z21.SetRBusOffset(offset);

    public bool SetEndpoint(string endpoint,int value) =>
        _inner switch
        {
            DccExCommandCenter dccEx =>
                dccEx.SetEndpoint(endpoint,value),

            RocoZ21CommandCenter z21 =>
                z21.SetEndpoint(endpoint,value),

            _ => false
        };

    public bool Connected=>_inner.Connected;
    public string Type=>_inner.Type;
    public string Name=>_inner.Name;
    public string Endpoint=>_inner.Endpoint;
    public bool EmergencyPauseStateKnown=>_inner.EmergencyPauseStateKnown;
    public bool EmergencyPaused=>_inner.EmergencyPaused;

    public event Action<string>? RawInfo;
    public event Action<StationInfo>? StationInfoChanged;
    public event Action<TrackInfo>? TrackConfigurationChanged;
    public event Action<int[]>? CurrentTelemetryChanged;
    public event Action<int[]>? TripTelemetryChanged;
    public event Action<PowerFeedback>? PowerFeedbackChanged;
    public event Action<LocoFeedback>? LocoFeedbackChanged;
    public event Action<int, bool>? SensorFeedbackChanged;
    public event Action<int, bool>? AccessoryFeedbackChanged;
    public event Action<bool>? ConnectionChanged;

    public Task<bool> SendRawAsync(string command,bool log=true,CancellationToken ct=default)
    {
        if (!AllowsThrottle(command)) return Task.FromResult(false);
        return _inner.SendRawAsync(command,log,ct);
    }

    // DCC-EX throttle frames: t [register] cab speed direction. Leave
    // queries, emergency stops and unrelated raw commands untouched.
    public bool AllowsThrottle(string command, Func<int,bool>? managed = null)
    {
        foreach (var frame in command.Split(['<','>','\r','\n'],StringSplitOptions.RemoveEmptyEntries))
        {
            var fields = frame.Trim().Split((char[]?)null,StringSplitOptions.RemoveEmptyEntries);
            if (fields.Length is not (4 or 5) || fields[0] != "t") continue;
            if (!int.TryParse(fields[^3],out var address) || !int.TryParse(fields[^2],out var speed)) return false;
            if (speed > 0 && (speed > LimitSpeed(address,speed) || managed?.Invoke(address) == true)) return false;
        }
        return true;
    }
    public Task<bool> SetTrackPowerAsync(bool on,bool includeProgramming=true,CancellationToken ct=default)=>_inner.SetTrackPowerAsync(on,includeProgramming,ct);
    public Task<bool> SetProgrammingPowerAsync(bool on,CancellationToken ct=default)=>_inner.SetProgrammingPowerAsync(on,ct);
    public Task<bool> EmergencyStopAsync(CancellationToken ct=default)=>_inner.EmergencyStopAsync(ct);
    public Task<bool> SetLocoAsync(
        int address,
        int speed,
        bool forward,
        CancellationToken ct = default)
    {
        if (speed > LimitSpeed(address, speed)) return Task.FromResult(false);
        var inverted = LocomotiveDirectionInverted(address);

        var physicalForward =
            MapDirection(
                address,
                forward);

        _log.LogInformation(
            "Loco direction TX #{Address}: logical={LogicalDirection} invert={Invert} physical={PhysicalDirection} speed={Speed}",
            address,
            forward ? "forward" : "reverse",
            inverted,
            physicalForward ? "forward" : "reverse",
            speed);

        return _inner.SetLocoAsync(
            address,
            speed,
            physicalForward,
            ct);
    }
    public Task<bool> RequestLocoAsync(int address,CancellationToken ct=default)=>_inner.RequestLocoAsync(address,ct);
    public Task<bool> SetLocoFunctionAsync(int address,int fn,bool active,CancellationToken ct=default)=>_inner.SetLocoFunctionAsync(address,fn,active,ct);
    public Task<bool> SetTurnoutAsync(int address,bool closed,CancellationToken ct=default)=>_inner.SetTurnoutAsync(address,closed,ct);
    public Task<bool> SetAccessoryAsync(int address,bool active,CancellationToken ct=default)=>_inner.SetAccessoryAsync(address,active,ct);
    public Task<bool> SetSignalAspectAsync(int address,int aspect,CancellationToken ct=default)=>_inner.SetSignalAspectAsync(address,aspect,ct);
    public Task<bool> SetVPinAsync(int vpin,bool active,CancellationToken ct=default)=>_inner.SetVPinAsync(vpin,active,ct);
    public Task<bool> SetDccExTurnoutAsync(int id,bool thrown,CancellationToken ct=default)=>_inner.SetDccExTurnoutAsync(id,thrown,ct);
    public Task<bool> RequestTrackConfigurationAsync(CancellationToken ct=default)=>_inner.RequestTrackConfigurationAsync(ct);
    public Task<bool> RequestCurrentTelemetryAsync(CancellationToken ct=default)=>_inner.RequestCurrentTelemetryAsync(ct);
    public Task<bool> RequestTripTelemetryAsync(CancellationToken ct=default)=>_inner.RequestTripTelemetryAsync(ct);
    public Task<bool> RequestSensorSnapshotAsync(CancellationToken ct=default)=>_inner.RequestSensorSnapshotAsync(ct);
    public Task<CommandCenterProgrammingResult> ReadServiceCvAsync(int cv,CancellationToken ct=default)=>_inner.ReadServiceCvAsync(cv,ct);
    public Task<CommandCenterProgrammingResult> WriteServiceCvAsync(int cv,int value,CancellationToken ct=default)=>_inner.WriteServiceCvAsync(cv,value,ct);
    public Task<CommandCenterProgrammingResult> ReadPomCvAsync(int address,int cv,CancellationToken ct=default)=>_inner.ReadPomCvAsync(address,cv,ct);
    public Task<CommandCenterProgrammingResult> WritePomCvAsync(int address,int cv,int value,CancellationToken ct=default)=>_inner.WritePomCvAsync(address,cv,value,ct);
    public Task<CommandCenterProgrammingResult> ReadAccessoryPomCvAsync(int decoderAddress,int cv,CancellationToken ct=default)=>_inner.ReadAccessoryPomCvAsync(decoderAddress,cv,ct);
    public Task<CommandCenterProgrammingResult> WriteAccessoryPomCvAsync(int decoderAddress,int cv,int value,CancellationToken ct=default)=>_inner.WriteAccessoryPomCvAsync(decoderAddress,cv,value,ct);
}
