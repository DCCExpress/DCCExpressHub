using WatsonWebserver;
using WatsonWebserver.Core;
using WatsonHttpMethod = WatsonWebserver.Core.HttpMethod;

namespace DCCExpressHub.Net.Web;

public sealed partial class WatsonWebServerService
{
    void RegisterConfigurationRoutes(
        Webserver server)
    {
        var shunting = new ShuntingStore();
        Add(server, WatsonHttpMethod.GET, "/api/shunting-state", async ctx =>
            await SendAsync(ctx, shunting.Request(_paths)));
        Add(server, WatsonHttpMethod.POST, "/api/shunting-state", async ctx =>
        {
            using var input = await ReadBodyStreamAsync(ctx);
            ShuntingStore.State? state;
            try
            {
                state = await System.Text.Json.JsonSerializer.DeserializeAsync<ShuntingStore.State>(
                    input, System.Text.Json.JsonSerializerOptions.Web, ctx.Token);
            }
            catch (System.Text.Json.JsonException) { state = null; }
            await SendAsync(ctx, state is null
                ? HubApiResponse.Error(400, new { error = "invalid_puzzle" })
                : shunting.Request(_paths, state));
        });
        Add(server, WatsonHttpMethod.GET, "/api/city-economy", async ctx =>
            await SendAsync(ctx, Service<CityEconomyRuntime>().Request()));
        Add(server, WatsonHttpMethod.POST, "/api/city-economy", async ctx =>
        {
            using var input = await ReadBodyStreamAsync(ctx);
            CityCommand? command;
            try
            {
                command = await System.Text.Json.JsonSerializer.DeserializeAsync<CityCommand>(input,
                    System.Text.Json.JsonSerializerOptions.Web, ctx.Token);
            }
            catch (System.Text.Json.JsonException) { command = null; }
            await SendAsync(ctx, command == null
                ? HubApiResponse.Error(400, new { error = "invalid" })
                : Service<CityEconomyRuntime>().Request(command));
        });

        Add(server, WatsonHttpMethod.GET, "/api/economy-state", async ctx =>
        {
            await SendAsync(ctx, await this.GetEconomyStateAsync(ctx.Token));
        });
        Add(server, WatsonHttpMethod.POST, "/api/economy-state", async ctx =>
        {
            using var input = await ReadBodyStreamAsync(ctx);
            await SendAsync(ctx, await this.SaveEconomyStateAsync(input, ctx.Token));
        });

        Add(server, WatsonHttpMethod.GET, "/api/settings/automation", async ctx =>
        {
            var layout = Service<LayoutRuntime>();
            var mode = layout.ReedDetectionMode ? "reed" : "occupancy";
            var usePrecisionBraking = layout.PrecisionEnabled;
            await SendAsync(ctx, HubApiResponse.Ok(new { detectionMode = mode, usePrecisionBraking }));
        });

        Add(server, WatsonHttpMethod.GET, "/api/settings/automation/precision-history", async ctx =>
            await SendAsync(ctx, HubApiResponse.Ok(new { rows = Service<MovementRuntime>().BrakeHistory() })));

        Add(server, WatsonHttpMethod.GET, "/api/settings/automation/precision-check", async ctx =>
        {
            try
            {
                var layout = Service<LayoutRuntime>();
                var addresses = layout.BlocksForPersistence()
                    .Where(block => !block.TargetOnly && block.LocoAddress > 0)
                    .Select(block => (int)block.LocoAddress).ToHashSet();
                var enabled = layout.PrecisionEnabled;
                var rows = enabled && addresses.Count > 0
                    ? new PrecisionStopPlanner(_paths).Check(addresses).ToArray() : [];
                await SendAsync(ctx, HubApiResponse.Ok(new { enabled, addresses, rows }));
            }
            catch (Exception)
            {
                await SendAsync(ctx, HubApiResponse.Error(409, new { message = "Precision braking: check saved blocks and locomotive data." }));
            }
        });

        Add(server, WatsonHttpMethod.POST, "/api/settings/automation", async ctx =>
        {
            using var input = await ReadBodyStreamAsync(ctx);
            System.Text.Json.JsonDocument json;
            try
            {
                json = await System.Text.Json.JsonDocument.ParseAsync(input, cancellationToken: ctx.Token);
            }
            catch (System.Text.Json.JsonException)
            {
                await SendAsync(ctx, HubApiResponse.Error(400, new { ok = false, message = "Invalid automation settings JSON" }));
                return;
            }
            using (json)
            {
            var root = json.RootElement;
            var mode = root.ValueKind == System.Text.Json.JsonValueKind.Object &&
                root.TryGetProperty("detectionMode", out var property) &&
                property.ValueKind == System.Text.Json.JsonValueKind.String
                    ? property.GetString() : null;
            if (mode is not ("occupancy" or "reed"))
            {
                await SendAsync(ctx, HubApiResponse.Error(400, new { ok = false, message = "Invalid detection mode" }));
                return;
            }
            var layout = Service<LayoutRuntime>();
            var usePrecisionBraking = layout.PrecisionEnabled;
            if (root.TryGetProperty("usePrecisionBraking", out var flag))
            {
                if (flag.ValueKind is not (System.Text.Json.JsonValueKind.True or System.Text.Json.JsonValueKind.False))
                {
                    await SendAsync(ctx, HubApiResponse.Error(400, new { message = "Invalid precision setting" }));
                    return;
                }
                usePrecisionBraking = flag.GetBoolean();
            }
            if (usePrecisionBraking && mode == "reed")
            {
                await SendAsync(ctx, HubApiResponse.Error(400, new { message = "Precision braking requires occupancy detection" }));
                return;
            }
            var saved = Service<MovementRuntime>().SaveAutomationSettings(mode, usePrecisionBraking);
            await SendAsync(ctx, saved
                ? HubApiResponse.Ok(new { detectionMode = mode, usePrecisionBraking })
                : HubApiResponse.Error(409, new { ok = false, message = "Stop active movements and calibration before changing settings. Check configuration access." }));
            }
        });

        Add(
            server,
            WatsonHttpMethod.GET,
            "/api/loco-counters",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    await Service<LocomotiveConfigApi>()
                        .GetCountersAsync(
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.POST,
            "/api/loco-counters",
            async ctx =>
            {
                using var input =
                    await ReadBodyStreamAsync(
                        ctx);

                await SendAsync(
                    ctx,
                    await Service<LocomotiveConfigApi>()
                        .SaveCountersAsync(
                            input,
                            ctx.Token));
            });

        var history = new DecoderReadHistory(_paths);
        Add(server, WatsonHttpMethod.GET, "/api/decoder-history", async ctx =>
        {
            await SendAsync(ctx, await history.ListAsync(Query(ctx, "locoId"), ctx.Token));
        });
        Add(server, WatsonHttpMethod.POST, "/api/decoder-history", async ctx =>
        {
            using var input = await ReadBodyStreamAsync(ctx);
            await SendAsync(ctx, await history.SaveAsync(input, ctx.Token));
        });
        Add(server, WatsonHttpMethod.DELETE, "/api/decoder-history", async ctx =>
        {
            await SendAsync(ctx, await history.DeleteAsync(Query(ctx, "locoId"), Query(ctx, "id"), ctx.Token));
        });
        Add(server, WatsonHttpMethod.POST, "/api/decoder-history/baseline", async ctx =>
        {
            await SendAsync(ctx, await history.SetBaselineAsync(Query(ctx, "locoId"), Query(ctx, "id"), false, ctx.Token));
        });
        Add(server, WatsonHttpMethod.DELETE, "/api/decoder-history/baseline", async ctx =>
        {
            await SendAsync(ctx, await history.SetBaselineAsync(Query(ctx, "locoId"), Query(ctx, "id"), true, ctx.Token));
        });

        Add(
            server,
            WatsonHttpMethod.GET,
            "/api/decoder-profiles",
            async ctx =>
            {
                await SendAsync(ctx,
                    await Service<LocomotiveConfigApi>()
                        .GetDecoderProfilesAsync(ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.POST,
            "/api/decoder-profiles",
            async ctx =>
            {
                using var input = await ReadBodyStreamAsync(ctx);
                await SendAsync(ctx,
                    await Service<LocomotiveConfigApi>()
                        .SaveDecoderProfileAsync(input, ctx.Token));
            });

        Add(server, WatsonHttpMethod.GET, "/api/wagons", async ctx =>
            await SendAsync(ctx, await Service<LocomotiveConfigApi>().GetWagonsAsync(ctx.Token)));
        Add(server, WatsonHttpMethod.GET, "/api/wagons/counters", async ctx =>
            await SendAsync(ctx, Service<LocomotiveConfigApi>().GetWagonCounters()));
        Add(server, WatsonHttpMethod.POST, "/api/wagons", async ctx =>
        {
            using var input = await ReadBodyStreamAsync(ctx);
            await SendAsync(ctx, await Service<LocomotiveConfigApi>().SaveWagonsAsync(input, ctx.Token));
        });

        Add(
            server,
            WatsonHttpMethod.GET,
            "/api/locos",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    await Service<LocomotiveConfigApi>()
                        .GetLocosAsync(
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.POST,
            "/api/locos",
            async ctx =>
            {
                using var input =
                    await ReadBodyStreamAsync(
                        ctx);

                await SendAsync(
                    ctx,
                    await Service<LocomotiveConfigApi>()
                        .SaveLocosAsync(
                            input,
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.GET,
            "/api/calibration",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    Service<CalibrationApi>()
                        .Get());
            });

        Add(
            server,
            WatsonHttpMethod.POST,
            "/api/calibration/start",
            async ctx =>
            {
                using var input =
                    await ReadBodyStreamAsync(
                        ctx);

                await SendAsync(
                    ctx,
                    await Service<CalibrationApi>()
                        .StartAsync(
                            input,
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.POST,
            "/api/calibration/stop",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    Service<CalibrationApi>()
                        .Stop());
            });

        Add(
            server,
            WatsonHttpMethod.POST,
            "/api/calibration/abort",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    Service<CalibrationApi>()
                        .Abort());
            });

        Add(
            server,
            WatsonHttpMethod.POST,
            "/api/calibration/estop",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    Service<CalibrationApi>()
                        .EmergencyStop());
            });

        Add(server, WatsonHttpMethod.GET, "/api/precision-braking",
            async ctx => await SendAsync(ctx,
                HubApiResponse.Ok(Service<PrecisionBrakingRuntime>().Snapshot())));

        // Fetch disk-backed certified stopping data independently of a trial session.
        Add(server, WatsonHttpMethod.POST, "/api/precision-braking/profile",
            async ctx =>
            {
                using var input = await ReadBodyStreamAsync(ctx);
                try
                {
                    using var document = await System.Text.Json.JsonDocument.ParseAsync(
                        input, cancellationToken: ctx.Token);
                    if (!document.RootElement.TryGetProperty("locoId", out var idElement)
                        || idElement.ValueKind != System.Text.Json.JsonValueKind.String
                        || string.IsNullOrWhiteSpace(idElement.GetString()))
                        throw new System.Text.Json.JsonException();
                    var profile = await Service<PrecisionBrakingRuntime>()
                        .GetSavedProfileAsync(idElement.GetString()!, ctx.Token);
                    await SendAsync(ctx, HubApiResponse.Ok(profile));
                }
                catch (System.Text.Json.JsonException)
                {
                    await SendAsync(ctx, HubApiResponse.Error(400,
                        new { ok = false, message = "invalid_locomotive_id" }));
                }
            });

        Add(server, WatsonHttpMethod.POST, "/api/precision-braking/confirm-solo",
            async ctx =>
            {
                using var input = await ReadBodyStreamAsync(ctx);
                try
                {
                    var request = await System.Text.Json.JsonSerializer.DeserializeAsync<
                        PrecisionBrakingRuntime.SoloConfirmation>(input,
                        System.Text.Json.JsonSerializerOptions.Web, ctx.Token);
                    if (request is null) throw new System.Text.Json.JsonException();
                    var profile = await Service<PrecisionBrakingRuntime>().ConfirmSoloAsync(request, ctx.Token);
                    await SendAsync(ctx, profile != null
                        ? HubApiResponse.Ok(profile)
                        : HubApiResponse.Error(409, new { ok = false, message = "braking_confirmation_unavailable" }));
                }
                catch (System.Text.Json.JsonException)
                {
                    await SendAsync(ctx, HubApiResponse.Error(400,
                        new { ok = false, message = "invalid_braking_confirmation" }));
                }
            });

        Add(server, WatsonHttpMethod.POST, "/api/precision-braking/start",
            async ctx =>
            {
                using var input = await ReadBodyStreamAsync(ctx);
                try
                {
                    var request = await System.Text.Json.JsonSerializer.DeserializeAsync<
                        PrecisionBrakingRuntime.TrialRequest>(input,
                        new System.Text.Json.JsonSerializerOptions(
                            System.Text.Json.JsonSerializerDefaults.Web), ctx.Token);
                    if (request is null) throw new System.Text.Json.JsonException();
                    var result = await Service<PrecisionBrakingRuntime>().StartAsync(request);
                    await SendAsync(ctx, result.Ok
                        ? HubApiResponse.Ok(Service<PrecisionBrakingRuntime>().Snapshot())
                        : HubApiResponse.Error(409, new { ok = false, message = result.Error }));
                }
                catch (System.Text.Json.JsonException)
                {
                    await SendAsync(ctx, HubApiResponse.Error(400,
                        new { ok = false, message = "invalid_braking_request" }));
                }
            });

        Add(server, WatsonHttpMethod.POST, "/api/precision-braking/measure",
            async ctx =>
            {
                using var input = await ReadBodyStreamAsync(ctx);
                try
                {
                    var measurement = await System.Text.Json.JsonSerializer.DeserializeAsync<
                        PrecisionBrakingRuntime.TrialMeasurement>(input,
                        new System.Text.Json.JsonSerializerOptions(
                            System.Text.Json.JsonSerializerDefaults.Web), ctx.Token);
                    if (measurement is null) throw new System.Text.Json.JsonException();
                    var result = await Service<PrecisionBrakingRuntime>().RecordAsync(measurement);
                    await SendAsync(ctx, result.Ok
                        ? HubApiResponse.Ok(Service<PrecisionBrakingRuntime>().Snapshot())
                        : HubApiResponse.Error(409, new { ok = false, message = result.Error }));
                }
                catch (System.Text.Json.JsonException)
                {
                    await SendAsync(ctx, HubApiResponse.Error(400,
                        new { ok = false, message = "invalid_braking_measurement" }));
                }
            });

        Add(server, WatsonHttpMethod.POST, "/api/precision-braking/rebaseline",
            async ctx =>
            {
                var runtime = Service<PrecisionBrakingRuntime>();
                var result = runtime.RequestBaseline();
                await SendAsync(ctx, result.Ok
                    ? HubApiResponse.Ok(runtime.Snapshot())
                    : HubApiResponse.Error(409, new { ok = false, message = result.Error }));
            });

        Add(server, WatsonHttpMethod.POST, "/api/precision-braking/continue",
            async ctx =>
            {
                var runtime = Service<PrecisionBrakingRuntime>();
                var result = runtime.ContinueTraining();
                await SendAsync(ctx, result.Ok
                    ? HubApiResponse.Ok(runtime.Snapshot())
                    : HubApiResponse.Error(409, new { ok = false, message = result.Error }));
            });

        Add(server, WatsonHttpMethod.POST, "/api/precision-braking/approve",
            async ctx =>
            {
                var result = await Service<PrecisionBrakingRuntime>().ApproveAsync();
                await SendAsync(ctx, result.Ok
                    ? HubApiResponse.Ok(Service<PrecisionBrakingRuntime>().Snapshot())
                    : HubApiResponse.Error(409, new { ok = false, message = result.Error }));
            });

        Add(server, WatsonHttpMethod.POST, "/api/precision-braking/abort",
            async ctx =>
            {
                await Service<PrecisionBrakingRuntime>().AbortTrainingAsync();
                await SendAsync(ctx, HubApiResponse.Ok(Service<PrecisionBrakingRuntime>().Snapshot()));
            });

        Add(server, WatsonHttpMethod.POST, "/api/precision-braking/stop",
            async ctx =>
            {
                await Service<PrecisionBrakingRuntime>().StopAsync();
                await SendAsync(ctx, HubApiResponse.Ok(
                    Service<PrecisionBrakingRuntime>().Snapshot()));
            });

        Add(server, WatsonHttpMethod.POST, "/api/precision-braking/estop",
            async ctx =>
            {
                await Service<PrecisionBrakingRuntime>().EmergencyStopAsync();
                await SendAsync(ctx, HubApiResponse.Ok(
                    Service<PrecisionBrakingRuntime>().Snapshot()));
            });

        Add(
            server,
            WatsonHttpMethod.GET,
            "/api/function-bindings",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    await Service<LocomotiveConfigApi>()
                        .GetFunctionBindingsAsync(
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.POST,
            "/api/function-bindings",
            async ctx =>
            {
                using var input =
                    await ReadBodyStreamAsync(
                        ctx);

                await SendAsync(
                    ctx,
                    await Service<LocomotiveConfigApi>()
                        .SaveFunctionBindingsAsync(
                            input,
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.GET,
            "/api/layout",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    await Service<LayoutConfigApi>()
                        .GetLayoutAsync(
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.POST,
            "/api/layout",
            async ctx =>
            {
                using var input =
                    await ReadBodyStreamAsync(
                        ctx);

                await SendAsync(
                    ctx,
                    await Service<LayoutConfigApi>()
                        .SaveLayoutAsync(
                            input,
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.GET,
            "/version.json",
            VersionAsync);

        Add(
            server,
            WatsonHttpMethod.GET,
            "/api/automations",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    await Service<AutomationConfigApi>()
                        .GetAsync(
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.GET,
            "/api/automations/previous",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    await Service<AutomationConfigApi>()
                        .GetPreviousAsync(
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.POST,
            "/api/automations",
            async ctx =>
            {
                using var input =
                    await ReadBodyStreamAsync(
                        ctx);

                await SendAsync(
                    ctx,
                    await Service<AutomationConfigApi>()
                        .SaveAsync(
                            input,
                            DeclaredLength(
                                ctx),
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.GET,
            "/api/signal-logic",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    await Service<LayoutConfigApi>()
                        .GetSignalLogicAsync(
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.POST,
            "/api/signal-logic",
            async ctx =>
            {
                using var input =
                    await ReadBodyStreamAsync(
                        ctx);

                await SendAsync(
                    ctx,
                    await Service<LayoutConfigApi>()
                        .SaveSignalLogicAsync(
                            input,
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.GET,
            "/api/runtime",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    Service<RuntimeSystemApi>()
                        .GetRuntime());
            });

        Add(
            server,
            WatsonHttpMethod.GET,
            "/api/status",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    Service<RuntimeSystemApi>()
                        .GetStatus());
            });

        Add(
            server,
            WatsonHttpMethod.POST,
            "/api/emergency-stop",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    await Service<RuntimeSystemApi>()
                        .EmergencyStopAsync(
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.GET,
            "/api/device-config",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    await Service<DeviceConfigApi>()
                        .GetAsync(
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.POST,
            "/api/device-config",
            async ctx =>
            {
                using var input =
                    await ReadBodyStreamAsync(
                        ctx);

                await SendAsync(
                    ctx,
                    await Service<DeviceConfigApi>()
                        .SaveAsync(
                            input,
                            DeclaredLength(
                                ctx),
                            ctx.Token));
            });

        Add(
            server,
            WatsonHttpMethod.GET,
            "/api/s88-status",
            async ctx =>
            {
                await SendAsync(
                    ctx,
                    Service<RuntimeSystemApi>()
                        .GetS88Status());
            });
    }

    async Task VersionAsync(
        HttpContextBase ctx)
    {
        var physical =
            Path.Combine(
                _paths.WebRootPath,
                "version.json");

        if (File.Exists(physical))
        {
            await SendPhysicalFileAsync(
                ctx,
                physical,
                "application/json",
                false);

            return;
        }

        await SendAsync(
            ctx,
            HubApiResponse.Ok(
                new
                {
                    version =
                        "net10-development",
                    backend =
                        "dotnet"
                }));
    }


}
