using System.Diagnostics;

namespace DCCExpressHub.Net.Web;

public sealed record SurveyReference(ushort First, ushort Second, double DistanceMm, int RoundTrips = 0, bool AutoRetry = false)
{
    internal Func<int, bool>? ConfirmBlock { get; private init; }
    public SurveyReference WithTracking(TrainTrackingRuntime tracking, int address) =>
        this with { ConfirmBlock = id => tracking.IsCertainAt(address, id) };
}
public sealed record SurveySample(double Speed, double? Deviation, string Grade)
{
    public static SurveySample[] Evaluate(IReadOnlyList<double> values)
    {
        if (values.Count < 3)
            return values.Select(v => new SurveySample(v, null, "single")).ToArray();

        // Freeze the reference before retries so that a bad repeat cannot move the goalposts.
        var median = values.Take(3).Order().ElementAt(1);
        return values.Select(v =>
        {
            var deviation = Math.Abs(v - median) / median * 100;
            var grade = deviation <= 3 + 1e-10 ? "good" : deviation <= 5 + 1e-10 ? "fair" : "outlier";
            return new SurveySample(v, deviation, grade);
        }).ToArray();
    }
}

public sealed record SurveyReading(SurveyReference Reference, int SpeedStep, double? Seconds, double? MmPerSecond)
{
    public double[] Outbound { get; init; } = [];
    public double[] Inbound { get; init; } = [];
    public int Pass { get; init; }
    public bool Turning { get; init; }
    public bool OutboundForward { get; init; }
    public string? SaveStatus { get; init; }
    public SurveySample[] OutboundSamples => SurveySample.Evaluate(Outbound);
    public SurveySample[] InboundSamples => SurveySample.Evaluate(Inbound);
    public double? OutboundMean => Mean(OutboundSamples);
    public double? InboundMean => Mean(InboundSamples);
    static double? Mean(SurveySample[] samples) =>
        samples.Where(s => s.Grade != "outlier").Average(s => (double?)s.Speed);

    public bool NeedsOutbound => OutboundSamples.Count(s => s.Grade != "outlier") < Math.Max(1, Reference.RoundTrips);
    public bool NeedsInbound => InboundSamples.Count(s => s.Grade != "outlier") < Reference.RoundTrips;
    public bool Complete => Pass >= Math.Max(1, Reference.RoundTrips * 2) &&
        (Reference.RoundTrips == 0 || Pass % 2 == 0) && !NeedsOutbound && !NeedsInbound && MmPerSecond > 0;
    public bool RetryPending => Reference.AutoRetry && Reference.RoundTrips == 3 &&
        Pass >= 6 && Pass < 10 && !Complete && MmPerSecond > 0;
}

// Passive observer only. Route authority, stopping and cancellation stay with MovementRuntime.
public sealed class TrackSurvey(SurveyReference reference, int speedStep)
{
    readonly object _gate = new();
    long? _first, _second;
    bool _invalid, _moving;

    readonly List<double> _outbound = [], _inbound = [];
    SurveyReference _active = reference;
    public int Pass { get; private set; } = 1;
    public int Total => Math.Max(1, Reference.RoundTrips * 2);
    private SurveyReference Reference { get; } = reference;

    public SurveyReading CompletePass()
    {
        lock (_gate)
        {
            _moving = false;
            var result = Result();
            var values = Pass % 2 == 1 ? _outbound : _inbound;
            // A retry is always a full round trip. Transit in the already complete
            // direction must not replace an accepted sample or affect its average.
            if (result.MmPerSecond is double speed &&
                (Pass <= Total || SurveySample.Evaluate(values).Count(s => s.Grade != "outlier") < 3))
                values.Add(speed);
            return result with { Outbound = _outbound.ToArray(), Inbound = _inbound.ToArray(), Pass = Pass };
        }
    }

    public void Next(SurveyReference next)
    {
        lock (_gate)
        {
            Pass++;
            _active = next;
            _first = _second = null;
            _invalid = _moving = false;
        }
    }

    // One electrical section can span several adjacent track nodes and turnouts.
    // A second visit after another detector is ambiguous, so exclude that address.
    internal static List<int> Sections(MovementPlanModel plan)
    {
        List<int> order = [];
        void Add(int address)
        {
            if (address is > 0 and <= 65535 && (order.Count == 0 || order[^1] != address))
                order.Add(address);
        }
        Add(plan.Blocks[0].SensorAddress ?? 0);
        foreach (var resource in plan.Resources)
        {
            foreach (var address in resource.Detectors) Add(address);
            Add(resource.SensorAddress ?? 0);
        }
        Add(plan.Blocks[^1].SensorAddress ?? 0);
        return order;
    }

    // Occupancy measures entry boundaries. The same boundary in reverse is the
    // entry to the previous electrical section. Reed contacts are point sensors.
    public static Dictionary<int, int> ReverseMarkers(MovementPlanModel plan, bool reed)
    {
        var sections = Sections(plan);
        var markers = new Dictionary<int, int>();
        var ambiguous = plan.Resources.Where(r => r.Detectors.Length > 1).SelectMany(r => r.Detectors).ToHashSet();
        foreach (var address in Sensors(plan).Keys)
        {
            var index = sections.IndexOf(address);
            if (reed) markers[address] = address;
            else if (index > 0 && !ambiguous.Contains(address) && !ambiguous.Contains(sections[index-1]))
                markers[address] = sections[index-1];
        }
        return markers;
    }

    public static Dictionary<int, int> Sensors(MovementPlanModel plan)
    {
        if (plan.Blocks.Length < 2) return [];
        var sections = Sections(plan);
        var unique = sections.GroupBy(a => a).Where(g => g.Count() == 1).Select(g => g.Key).ToHashSet();
        var sensors = new Dictionary<int, int>();
        foreach (var r in plan.Resources)
            foreach (var a in r.Detectors.Append(r.SensorAddress ?? 0))
                if (unique.Contains(a) && a != plan.Blocks[0].SensorAddress)
                    sensors.TryAdd(a, r.NodeIndex ?? -1);
        return sensors;
    }

    public static bool Fits(SurveyReference pair, MovementPlanModel plan)
    {
        if (plan.Blocks.Length < 2 || pair.RoundTrips is < 0 or > 3 || pair.First == plan.Blocks[^1].SensorAddress || pair.First == 0 || pair.Second == 0 || pair.First == pair.Second ||
            !double.IsFinite(pair.DistanceMm) || pair.DistanceMm <= 0)
            return false;
        var sensors = Sensors(plan);
        // A segment can contain several detectors without a known internal order.
        // In that case the actual ON edges establish the order.
        return sensors.TryGetValue(pair.First, out var a) && sensors.TryGetValue(pair.Second, out var b) && a <= b;
    }

    public void Throttle(int speed)
    {
        lock (_gate)
        {
            _moving = speed == speedStep && speed > 0;
            if (!_moving && _first != null && _second == null) _invalid = true;
        }
    }

    public void OnEntry(ushort address, long ticks)
    {
        if (address != _active.First && address != _active.Second) return;
        lock (_gate)
        {
            if (!_moving || _second != null) _invalid = true;
            else if (address == _active.First && _first == null) _first = ticks;
            else if (address == _active.Second && _first < ticks) _second = ticks;
            else _invalid = true;
        }
    }

    public SurveyReading Result()
    {
        lock (_gate)
        {
            double? seconds = !_invalid && _first is long start && _second is long end
                ? Stopwatch.GetElapsedTime(start, end).TotalSeconds : null;
            var speed = PrecisionBrakingProfile.TrialSpeed(Reference.DistanceMm, seconds);
            return new(Reference, speedStep, seconds, speed > 0 ? speed : null);
        }
    }
}
