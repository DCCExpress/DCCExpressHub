using DCCExpressHub.Net.CommandCenter;
using System.Collections.Concurrent;

namespace DCCExpressHub.Net.Web;

public sealed class HubState
{
    public bool TrackPower, ProgrammingPower, ProgrammingJoined, EmergencyStop;
    public StationInfo Station=new();
    public ConcurrentDictionary<int,TrackState> Tracks=new();
    public ConcurrentDictionary<int,LocoFeedback> Locos=new();

    // Independent of decoder feedback. Missing orientation preserves the
    // existing convention (DCC forward == layout forward).
    public event Action<int>? LocoOrientationChanged;
    private readonly ConcurrentDictionary<int, bool> locoOrientationReversed = new();

    internal readonly object PositionGate = new();

    public bool IsLocoOrientationReversed(int locoAddress)
    {
        lock (PositionGate)
            return this.locoOrientationReversed.TryGetValue(locoAddress, out var reversed) && reversed;
    }

    public void SetLocoOrientationReversed(int locoAddress, bool reversed)
    {
        bool changed;
        lock (PositionGate)
            changed = SetOrientationLocked(locoAddress, reversed);
        if (changed) PublishOrientation(locoAddress);
    }

    // LayoutRuntime uses the same gate for the block transfer. No callbacks under it.
    internal bool SetOrientationLocked(int address, bool reversed) =>
        reversed ? locoOrientationReversed.TryAdd(address, true)
                 : locoOrientationReversed.TryRemove(address, out _);

    internal void PublishOrientation(int address) => LocoOrientationChanged?.Invoke(address);

    public void ClearLocoOrientation(int locoAddress)
    {
        this.SetLocoOrientationReversed(locoAddress, false);
    }

    public int[] ReversedLocoAddresses() => this.locoOrientationReversed.Keys.ToArray();

    // XOR is its own inverse: the same orientation converts in both directions.
    public bool ToLayoutForward(int locoAddress, bool decoderForward)
    {
        return decoderForward ^ this.IsLocoOrientationReversed(locoAddress);
    }

    public bool ToDecoderForward(int locoAddress, bool layoutForward)
    {
        return layoutForward ^ this.IsLocoOrientationReversed(locoAddress);
    }
    public sealed class TrackState { public string Mode=""; public int? CurrentMa; public int? TripMa; public bool Overload; public bool? Power; }
}
