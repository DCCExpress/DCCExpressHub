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
    // No automatic writers until confirmed arrival and reassignment are wired.
    private readonly ConcurrentDictionary<int, bool> locoOrientationReversed = new();

    public bool IsLocoOrientationReversed(int locoAddress)
    {
        return this.locoOrientationReversed.TryGetValue(locoAddress, out var reversed) && reversed;
    }

    public void SetLocoOrientationReversed(int locoAddress, bool reversed)
    {
        if (reversed)
            this.locoOrientationReversed[locoAddress] = true;
        else
            this.locoOrientationReversed.TryRemove(locoAddress, out _);
    }

    public void ClearLocoOrientation(int locoAddress)
    {
        this.locoOrientationReversed.TryRemove(locoAddress, out _);
    }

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
