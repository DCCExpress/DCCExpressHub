using System.Reflection;
using DCCExpressHub.Net.CommandCenter;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

static class SpeedStepTests
{
    private delegate void Parse(ReadOnlySpan<byte> data);

    public static void Run()
    {
        using var station = new RocoZ21CommandCenter(
            new ConfigurationBuilder().Build(), NullLogger<RocoZ21CommandCenter>.Instance);
        var parse = typeof(RocoZ21CommandCenter)
            .GetMethod("ProcessXBus", BindingFlags.NonPublic | BindingFlags.Instance)!
            .CreateDelegate<Parse>(station);
        LocoFeedback? state = null;
        station.LocoFeedbackChanged += x => state = x;

        foreach (bool forward in new[] { false, true })
        {
            void Check(int mode, int code, int steps, int expected)
            {
                state = null;
                parse([0xEF, 0, 3, (byte)(8 | mode), (byte)((forward ? 128 : 0) | code), 16, 0, 0, 0, 0]);
                if (steps == 0 ? state != null :
                    state != new LocoFeedback(3, expected, forward, 1) { SpeedSteps = steps })
                    throw new Exception($"Z21 mode {mode}, code {code}, expected {expected}, got {state}");
            }

            for (int code = 0; code <= 127; code++)
                Check(4, code, 128, Math.Max(0, code - 1));
            for (int code = 0; code <= 15; code++)
                Check(0, code, 14, Math.Max(0, code - 1) * 9);
            foreach (int code in new[] { 0, 1, 16, 17 })
                Check(2, code, 28, 0);
            for (int n = 0; n < 28; n++)
                Check(2, 2 + n / 2 + (n % 2) * 16, 28, (int)Math.Ceiling((n + 1) * 4.5));
            Check(1, 3, 0, 0);
            Check(0, 16, 0, 0);
            Check(2, 32, 0, 0);
        }
    }
}
