using System.Text.Json;

namespace DCCExpressHub.Net.Web;

public sealed partial class LayoutRuntime
{
    // Presence means closed, including an empty reason. Never synthesize occupancy.
    Dictionary<ushort, string> _closures = new();
    string ClosurePath => Path.Combine(_env.ContentRootPath, "data", "state", "block-closures.json");

    void LoadClosures()
    {
        if (!File.Exists(ClosurePath)) return;
        _closures = JsonSerializer.Deserialize<Dictionary<ushort, string>>(File.ReadAllText(ClosurePath))
            ?? throw new InvalidDataException("Invalid block closure state");
        if (_closures.Values.Any(value => value == null))
            throw new InvalidDataException("Invalid block closure reason");
    }

    internal bool IsBlockClosed(int id)
    {
        lock (_gate) return id is > 0 and <= ushort.MaxValue && _closures.ContainsKey((ushort)id);
    }

    internal bool IsClosedSensor(ushort address)
    {
        lock (_gate) return _closures.Count != 0 &&
            _blocks.Any(b => b.SensorAddress == address && _closures.ContainsKey(b.Id));
    }

    internal ushort[] ClosedBlockIds()
    {
        lock (_gate) return _closures.Keys.ToArray();
    }

    // Only called while Dispatcher excludes concurrent acquisitions.
    internal string? ChangeClosure(ushort id, bool closed, string reason)
    {
        lock (_gate)
        {
            var block = _blocks.FirstOrDefault(b => b.Id == id);
            if (id == 0 || block == null || _blocks.Count(b => b.Id == id) != 1 || reason.Length > 160)
                return "invalid";
            if (_closures.ContainsKey(id) == closed) return "changed";
            if (closed)
            {
                if (block.HasRuntimeState || block.TrailingLoco != 0 || block.Arrival != null) return "busy";
                if (block.SensorAddress == 0 || (!ReedDetectionMode &&
                    (!_sensorStates.TryGetValue(block.SensorAddress, out var occupied) || occupied)))
                    return "sensor";
            }
            var next = new Dictionary<ushort, string>(_closures);
            if (closed) next[id] = reason.Trim();
            else next.Remove(id);
            try
            {
                var file = ClosurePath;
                Directory.CreateDirectory(Path.GetDirectoryName(file)!);
                File.WriteAllText(file + ".tmp", JsonSerializer.Serialize(next));
                File.Move(file + ".tmp", file, true);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                return "save";
            }
            _closures = next;
            return null;
        }
    }

    internal event Action? ClosuresChanged;

    internal void PublishClosures()
    {
        Changed?.Invoke("blockStateChanged", BlockSnapshot());
        ClosuresChanged?.Invoke();
    }
}
