# DCCExpressHub

[![Release](https://img.shields.io/github/v/release/DCCExpress/DCCExpressHub?include_prereleases&label=Release)](https://github.com/DCCExpress/DCCExpressHub/releases)
[![Last Commit](https://img.shields.io/github/last-commit/DCCExpress/DCCExpressHub/main)](https://github.com/DCCExpress/DCCExpressHub/commits/main)

![Windows](https://img.shields.io/badge/Platform-Windows-0078D4?logo=windows)
![Linux](https://img.shields.io/badge/Platform-Linux-FCC624?logo=linux&logoColor=black)
![Android](https://img.shields.io/badge/Platform-Android-3DDC84?logo=android&logoColor=white)

![.NET 10](https://img.shields.io/badge/.NET-10-512BD4?logo=dotnet&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-blue?logo=typescript&logoColor=white)
![Mantine](https://img.shields.io/badge/Mantine-9-339AF0?logo=mantine&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)

[![AI-assisted development](https://img.shields.io/badge/Development-AI--Assisted-7C3AED)](CREDITS.md#ai-assisted-development)

![DCC-EX](https://img.shields.io/badge/DCC--EX-Supported-E67E22)
![YaMoRC](https://img.shields.io/badge/YaMoRC-Supported-1B8B58)
![Z21](https://img.shields.io/badge/Z21-Supported-0077B6)
![LocoNet](https://img.shields.io/badge/LocoNet-Supported-7952B3)

**Survey train (experimental)** — In **Movements → Survey train**, choose a locomotive with a confirmed starting block and select a route to a different stop block. Select two sensors in travel order. The second may be the stop block sensor. Enter the distance between their activation points in millimetres. With occupancy detection, the adjacent section reports the same boundary on the return trip. Check both pairs before starting. Leave room for acceleration and braking. Supervise the locomotive alone on an isolated route. Choose one way, one round trip or three round trips. After a stop the Hub waits three seconds before attempting the return. A missing or invalid measurement ends the series at the stop block. In three-round mode, speeds are compared with the median of the first three readings in each direction. Green means up to 3% deviation, yellow up to 5%. Red readings are excluded. The Hub can run up to two additional round trips to replace outliers. Stop or Abort cancels the series. **Saved measurements** shows the latest successful results for each locomotive, travel direction and DCC step. Interrupted or unstable runs leave previous results intact. Survey results do not change braking profiles or layout lengths.

**Alpha 17 development build · 0.1.0-alpha.17** · [Linux & Raspberry Pi – Hub Manager](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#raspberry-pi)

**Alpha 16 user guide** — [English](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en) · [Deutsch](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=de) · [Magyar](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=hu)

The guide covers work in progress. Some features may be missing from the published builds, including the Alpha 15 package used in the Raspberry Pi example.

🌐 <a href="https://dccexpress.github.io/DCCExpressHubWeb/?lang=en" target="_blank" rel="noopener noreferrer"><strong>Visit the DCCExpressHub website ↗</strong></a> and select **Try WebHub** to explore a simplified demo in your browser. Draw a track layout and try the train controls without installing anything or connecting hardware.

**DCCExpressHub** is a model railway control and automation application supporting the **DCC-EX**, **Z21 + R-BUS**, and **LocoNet** protocols.

Drive locomotives, operate turnouts and signals, design your track layout, monitor occupancy sensors, and run automatic movements and timetables—all from one interface.

Available for:

- **Windows** — desktop application and server powered by .NET 10.
- **Linux** — runs as a server, with the interface available in a web browser.
- **Android** — standalone app with its own .NET 10 Hub and tablet-optimized interface; it can also serve other devices over the local network. **Tablet recommended.**

> [!WARNING]
> **Android – Layout Editing**
>
> Layout creation and editing must be performed on a PC. The Android app is intended for controlling and operating existing layouts.

On Android, enable **Allow other devices on LAN** to access the Hub from browsers on the same network. **This also allows you to create and edit layouts remotely from a PC browser while the Hub runs on your Android device.**

Android support is experimental; network command-station connections are available, but USB/serial connections are not yet supported.

To restore a workspace on Android, select the Hub backup ZIP directly in
**Import workspace from ZIP**. The picker may show all files. After the Hub confirms
the restore is staged, restart the Hub to apply it. Keep the ZIP compressed.

You can also control your railway from a computer, tablet, or phone on the same local network.

> [!WARNING]
> **DCCExpressHub is not a command station.** A connected command station generates the track signal; the Hub provides control, layout and automation on top of it.
>
The full route stays green while a Movement is running, including sections already released. A dashed green line shows a planned turnout branch that is not yet set. Use “Show planned routes” to hide the plan independently. The layout highlights reserved track in lime green once the Dispatcher has set the turnouts. The highlight follows each held section and clears on release. Lime green takes precedence over the yellow route button highlight. Occupied tracks stay red. The color alone does not confirm that the track is clear. Turn off “Show reserved routes” in the layout visibility settings to hide the highlight without changing reservations.

If a train stops between blocks, check the whole train’s position, the block assignment and any occupancy reports before starting a new run.

> **Automatic Movements and train tracking work in both Occupancy and Reed / Point mode — no scripts required.** Occupancy sensors provide continuous block feedback. In **Reed / Point** mode, the Hub uses momentary contacts together with the saved route graph, locomotive assignments and block reservations to run built-in automatic movements and track train arrivals. A reed pulse does **not** continuously prove that a block is free: correct sensor-to-block mapping, turnout states, direction and logical reservations remain essential. Test routes and safety behavior carefully before unattended operation.

![DCCExpressHub screenshot](doc/images/DccExpressHub-2026-10-07%20170732.png)

## Features

- [**Wagons**](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#locomotives-wagons) — give each passenger or freight car a unique code, picture, item number and notes. Collapse the passenger and freight groups independently. The browser remembers which groups you closed. The **Tillig 01500** template adds all three freight cars with separate codes and an editable default length of 118 mm per car. Check the length over buffers before coupling. In [**Locos → Consist**](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#locomotives-consist), select wagons starting with the one nearest the locomotive and choose **Pull** or **Push** for forward travel. The Hub adds up their lengths and records running time and estimated distance for each coupled wagon. Solo braking trials leave wagon counters unchanged.
- **Locomotive control** — speed, direction, and functions. Use **General → Notes** in the locomotive editor to save function lists, decoder details or maintenance records with each locomotive. Select the expand icon beside **Notes** for a larger editor, then choose **Done** and **Save**.
- **Turnouts and signals** — operate accessories from the control panel or track layout.
- **[Visual layout editor](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#elements)** — draw the track plan, set turnouts with a Route button or start selected Station-to-Station and Sequential movements with an Automation button.
- **Occupancy and train tracking** — track manually driven and automated trains with continuous occupancy sensors or Reed / Point contacts. If Drive to Block reports an unconfirmed position, [check the block assignments before resetting tracking](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#traffic-step-43).
- **[Track closures](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#traffic-step-38)** — close a free block to automatic and semi-automatic movements. A running sequence can wait and resume automatically when the track reopens. When driving manually, you must stop the train yourself.
- **City Economy** — share warehouse stock across devices, split freight between destinations and compare player earnings.
- **[Shunting puzzle](#playing-the-shunting-puzzle)** — rearrange real wagons to match a target order and track your time, pulls and coupling operations.
- **Routes and automatic movements** — automate movements with occupancy or reed contacts, without writing scripts. Type in either From or To to see matching routes immediately. Use both fields to narrow the list. Sequential movements reuse the previous destination as the next start block.
- **Timetables** — schedule automatic operations.
- **Flows and scripts** — set up event-driven automation or generate a starter script from a saved route graph. In Flow Editor, the **States** filters pass a message only when the current Hub state matches your selection. Use **Signal state** to check an aspect or **Locomotive state** to check motion, decoder direction or a function by number or binding.
- **Sound** — use audio announcements and other event-driven actions.
- **Decoder programming** — read and write supported CVs.
- **External devices** — DCCExpress S88 Adapter and ROCO Z21 WLANMAUS newGen handheld integration.
- **Gamepad control** — use compatible Bluetooth or USB controllers.
- **Multiple devices** — access the same railway from PCs, tablets, and phones.

## Alpha 16

The new [Hub Manager](#hub-manager-on-linux-and-raspberry-pi) runs independently of the Hub. Install a published Linux release, edit command station settings, restart the Hub or switch back to the previous installation from a browser.

Plan a sequence [on the track diagram](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#sequential-step-2) or [run two station shuttles](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#station-to-station). Back up your workspace before upgrading. See [Releases](https://github.com/DCCExpress/DCCExpressHub/releases) for packages and [build instructions](README-INSTALL.txt) for source builds.

**Choosing a movement.** Under **Movements**, choose **Station Routes** for a shuttle between stations or **Sequential** for a specific path. For a [single saved trip](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#traffic-step-15), add one route under **Sequential** and leave **Shuttle** and **Repeat sequence** off. Use **Quick Route** to drive to a destination without saving a plan. The former **Movement** tab is hidden. Existing runs and timetable references are preserved.

**Station-to-Station shuttles.** One task runs one assigned locomotive from its current end station to the other and back. Turn **Repeat** on for more round trips. Both paths must work without reversing en route. See [Chapter 17 · Station-to-Station](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#station-to-station).

1. Select a platform block in edit mode. Open **Track Block → Station → …**, [create or select a station](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#station-to-station-step-2) and save. On the [example layout](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#station-to-station), assign A1 and A2 to Central, B1 and B2 to Junction, and C1 and C2 to Riverside. Save the layout.
2. Open **Movements → Station Routes → New**. In [Station-to-Station settings](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#station-to-station-step-4), assign Szergej #12, select Central and Riverside, and add Junction as a VIA station with a fixed 15 s wait. Mirror it for the return. **Auto** uses the lowest-cost viable path. **Random** chooses among eligible free tracks up to the next stop. A specific VIA block always stays fixed.
3. Check that tracking places the stationary locomotive at either end. [Play](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#station-to-station-step-7) starts the task directly. A free B1 lets the train leave A1 even if both C1 and C2 are occupied. After [15 s at Junction](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#station-to-station-step-9) it waits for a clear path to either C1 or C2 and permission to proceed. [TaskMan → Why waiting?](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#station-to-station-step-10) shows the reason. A fixed 0 s wait still requires a stop. With **Pass through**, a path to a free track at Riverside must already be clear before departure.
4. The first flag finishes at the next safe block. [Last cycle](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#station-to-station-step-13) completes the round trip without restarting. **Stop** cancels the task even during a wait. **Abort** also requests E-STOP.

**Prevent a deadlock.** If C2 is unavailable and the first train holds B1 waiting for C1 and the second holds C1 waiting for B1, neither can leave. For opposing trains, [use separate tasks and passing tracks](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#station-to-station-step-15). Clone the task, assign another locomotive and specify B1 for one train and B2 for the other. Alternatively, [assign tracks by direction](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#station-to-station-step-18). Turn off mirroring and use B1 from Central to Riverside and B2 from Riverside to Central in both tasks. Schedule a stop on each track so the trains can meet even when each occupies the other’s destination. Check that both trains fit clear of shared turnouts and can exit in both directions. Stagger departures over shared single-track sections. The Hub cannot clear a deadlock automatically.

**Shuttle** lets a sequential movement retrace its route. Choose the outward journey between two different blocks, then enable **Shuttle**. For `A → B → C`, the train stops at C and returns via B to A. Intermediate stops and pass-through points apply in both directions. Enable **Repeat sequence** to keep running round trips. The departure wait at A applies once before each trip.

**[Sequential events and actions](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#sequential-step-37).** Open the saved sequence in the list editor and choose **Events & actions**. Target a numbered visit to play an announcement, switch a bound function or add a delay. For example, on a shuttle through B1, select the return visit under **Passing** to sound the horn only on the way back. Movement started and Movement finished apply once to the whole run. Check active functions after Stop or Abort.

The editor and Hub check the saved route graph for a unique return path over the same track and turnouts. If you start from an intermediate block, choose the occurrence that leads to the desired next block.

TaskMan shows the current block in green and the next block alongside it. During a scheduled stop, the current block turns orange and the time shown is the planned wait duration. Open the sequential movement card to see the full route with the current visit highlighted.

The badge beside **Task Manager** counts active runs. Under **Traffic control**, **Reservations** counts active route reservations and **Locks** counts locked turnouts. One reserved section can require several turnout locks.

While [**Awaiting state**](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#traffic-step-36) is visible, the Hub is waiting for data from Dispatcher or SwitchMan. A dash (—) means that count is still unknown. A zero means the corresponding service has reported no reservations or locks.

The bottom line of each TaskMan sequence card shows what the train is waiting for, including the next sensor while moving. **Traffic control → Why waiting?** lists only stopped trains and explains each wait.

**Ending a repeating sequence** — Use the second, forked flag on the sequence card, in the table or in Task Manager. [**Last cycle**](doc/images/sequence-last-cycle.png) confirms that the train will finish its planned stops and return to the start without departing again. A shuttle completes both directions. If the train is already waiting to restart, the run ends there. The saved **Repeat sequence** option stays on for the next manual start. The first flag still finishes at the next safe block.

Open [**LocoPanel settings**](doc/images/loco-settings.png) with the gear icon to choose **km/h** (default) or **DCC speed step** for the main panel and all locomotive cards. The browser remembers your choice. With a maximum step of 100 and a calibrated maximum of 120 km/h, step 20 reads **24 km/h** or **20 DCC**. Changing the unit only changes the display.

**Automatic and semi-automatic driving.** A blue **Automatic** badge identifies a [running sequence](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#loco-panel-step-4). A purple **Semi-automatic** badge identifies a [Quick Route](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#quick-route-step-4). The route and run status replace the slider, percentage presets and direction buttons. The Hub controls cruising speed, braking and waits. The speed display and function buttons remain visible.

**Each locomotive has its own controls.** In [card view](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#loco-panel-step-5) you can still drive other locomotives manually. The name, route and progress have fixed rows so Stop and Abort stay in place during [waits at zero speed](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#sequential-step-18). Expand the sequence card under **Movements** to see details such as which sensor the train is waiting for. Manual controls return when the Hub ends the run and releases that locomotive.

**Stop ends the run.** Press the yellow **Stop** button on the panel or card, or the square on the run’s row in [TaskMan](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#traffic-step-10) or [Movements](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#sequential-step-20). This halts the locomotive and cancels all remaining legs, shuttle returns and repeats, even during a wait. The saved plan stays available.

**Abort also requests E-STOP.** The red **Abort** button cancels the selected run and requests a station-wide emergency stop. Other trains are affected too. The global E-STOP remains in the layout status bar or above the active run on [mobile](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#loco-panel-step-8) and the programming page. Once the danger has passed, [Resume](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#loco-panel-step-7) releases the station’s emergency stop. Start a new run separately.

**Stop All and Abort All.** In the Task Manager header, Stop All stops all active movements and sequences. Abort All also requests E-STOP once at the command station. To stop just one run, use the square on its own row.

**Why this matters for precision braking.** Precision braking uses the stopping distance measured at cruising speed. After a stop between blocks, the train may have too little track left to reach that speed before braking begins. It could then stop short of or beyond the intended position. Check the train’s actual location and block assignment before starting a new run.

**Checking brake timing.** Open **Debug** and select [**Brake log**](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#stopping-step-14) beside **Refresh snapshot**. The Hub keeps the last 30 precision stops until it restarts. On the same measured section, it compares the average approach speed with the latest approved trial for that direction and DCC step. Green means within ±5%, orange means outside that range. The comparison does not change braking. The log estimates extra travel from command timing. Check the actual stopping position on the layout.

## What's new in Alpha14

- Build a sequence by choosing each route from the graph. The next leg starts at the previous destination. Check the full block path to distinguish routes with the same endpoints.
- In the timetable, add a From–To action even if the workspace has no scripts or saved sequences.

- In Flow Editor, select Train Event → `enter` and a specific block or the Block resource type to detect entry into a controlled movement's destination. This fires once per leg, independently of any extra Arrived conditions or delay. Use `arrived` for confirmed arrival. Unscoped inputs keep their previous behavior.

- Run the [precision braking trial](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#locomotives-precision-braking) with **the locomotive alone** on a supervised, isolated track. Leave the wagon settings in place. Enter the distance travelled from starting block OFF to destination ON. The Hub measures speed on every pass. Record a baseline and at least one fine-tuning stop in each direction before approval.
- After coupling wagons, save their total length, **Pull** or **Push** for forward travel, and electrical detectability. The Hub keeps the locomotive profile, accounts for undetected wagons ahead of the locomotive and checks the [whole train against the block](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#stopping). Verify the first stops under load in both directions.
- SwitchMan shows the locomotive holding a turnout reservation. The flow editor supports dragging event and action nodes onto the canvas.
- The locomotive decoder dialog supports CV ranges, saved readings and bit editing. In [Read history](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#locomotives-decoder-cv), star a reading to set the baseline for that locomotive. Compare another reading to see which values increased or decreased. Main-track reads require compatible feedback.
- The home page includes credits and offline license notices.

## Games introduced in Alpha13

### Choosing a game

Open the **Games** tab (gamepad icon) in the right panel. Click **Choose game** and select **City Economy**, **Shunting puzzle** or **Timetable**. In **Layout visibility**, toggle **Show labels** and **Show City Economy cards** independently of buildings without stopping the game. The browser remembers your selection locally. Switching panels does not stop a running timetable.

### Playing the shunting puzzle

The Hub saves the setup, column order and current round in the workspace at
`data/state/shunting.json`. Full workspace backups include this file. If the
workspace has no puzzle, you can import a legacy save from the current browser
profile. Reload the workspace version if another client has saved a newer round.

1. Select the locomotive by picture and name. In settings, match the headshunt and sidings to the real layout. Enter the wagons in their current order, set their colours and save. Letters distinguish wagons of the same colour.
2. Start a new target. The puzzle picks a reachable order from your current arrangement. With three to five wagons you use all of them. With more, the target contains five.
3. Drive the locomotive yourself and confirm each coupling or release in the panel. Each confirmation counts as one operation. Each tracked return from a siding to the headshunt counts as one pull, even with no wagons.
4. Put the wagons in the requested order on the target track and leave the locomotive uncoupled. The stopwatch stops automatically. **End game** stops the counters early. Stop the locomotive separately. Start the next round from the positions you just reached.

### Running a timetable

In **Games → Timetable**, stop the timetable and click **Edit timetable** on a PC. The [schedule table](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#timetable-step-1) opens directly. Click **Add row** and choose **From–To**, **Sequential Movement** or **Script**. For **From–To**, click **…** to select a route. Enable the row and save.

For a test, jump to just before the first departure, start the timetable and check that FastClock is advancing. A departure at `08:15` follows FastClock. A delay of `+00:02:00` fires two real minutes after starting the timetable, even if FastClock is paused.

**Finish** stops new scheduled departures for all clients. Check running scripts, movements and the clock separately.

### Using a tablet as a browser client

On the same local network, open the Hub's server address including its port in a browser such as Fully Kiosk Browser. Use the Hub computer's LAN address instead of localhost. Drag with one finger to pan and pinch with two to zoom. The track canvas keeps its native resolution throughout the gesture and saves the view when you release. In City Economy, tap crates and wagons to transfer cargo.

### Driving through a reversing loop

Assign the locomotive to its starting block and select its orientation relative to the block's Forward direction. Save the route graph after changing track directions. If a route enters the next block with the opposite reference direction, the Hub updates the locomotive's orientation on confirmed arrival. The decoder can keep driving in the same direction. Two successive reference changes restore the original orientation.

For manual driving, enable train tracking and check the [detection mode](#occupancy-vs-reed--point). In Reed / Point mode, the destination pulse must identify a unique block and a matching locomotive. Check the starting assignment, direction and turnout positions if tracking cannot identify the train. A repeated pulse at the current block should leave its orientation unchanged.

### Reading the train tracking table

Assign each locomotive to its actual starting block, then open **Automation → Tracking**. Check that the saved graph is ready and tracking is active. Without RailCom, an occupancy sensor tells the Hub that a section is occupied. A point contact only reports a passing train. The Hub matches events to locomotives using the starting assignment, track connections, turnout positions and direction. An ambiguous event is logged for review.

**Block** is the tracked block. **Next block** is a prediction. **Active sensors** and **Section parts** show the feedback associated with the locomotive. **Last sensor** and **Path** help trace recent events. **Confidence** describes this inference. A known block gives **certain**, a likely route match gives **likely**, and competing matches give **ambiguous**.

**RailCom position** independently lists the detectors currently reporting this DCC address. For example, as #3 leaves C1, a report from S6.2 · #12 can show it between blocks while Block still reads C1. A detector without a known location appears by number alone. A dash means no current address report. The track may still be occupied.

**Verification** compares the tracked locomotive with the detector of its current RailCom-enabled block. **Pending** allows two seconds for reports to settle. A single matching address gives green **Verified**. A single different address gives **Mismatch**. Check the actual train, its address and detector mapping. **Unverified** means the block lacks RailCom or the detector reports zero or several addresses. **Disabled** means tracking is inactive. A report elsewhere can help locate a misplaced train without changing its block assignment or issuing movement commands.

**F / R** beside the loco address shows the orientation reported relative to the detector. Reversing travel can leave this unchanged. **?** means orientation is missing or conflicting. If reports are unexpected, compare **Debug → RailCom live sensors** with the track plan and check the D0 sense setting against the detector configuration.

### Playing City Economy

**City Economy** runs on the .NET Hub. Open the Cities palette and place two cities with different products, or a city and an external terminal. Give each block a unique name, select freight tracks in each city's properties and save the layout. The same tracks serve loading and unloading.

1. Open City Economy and press Start. Default speed is 5×. The server continues while the browser is closed and pauses on restart. Pause or stop preserves progress. Reset clears the shared game.
2. Stop on a freight track. Choose a destination and tap a crate to fill the first empty wagon. Switch destinations between taps to split a load. Tap a yellow-marked wagon at the origin to return its cargo. Drive to each destination manually and tap a green-marked wagon to deliver. Use Bulk transfer for several wagons. The default train holds four wagons. Adjust capacity in Trains.
3. Watch the countdowns. When incoming goods fall below 30% of storage capacity or outgoing goods reach 80% or more, the city can hire a competitor after three simulated minutes. You can disable external trade per city. Deliveries to or from the terminal earn 70% of the base rate.
4. Save changes to the layout before playing. Finish deliveries before removing or replacing cities. The city game uses data/state/city-economy.json separately from legacy industry saves. Old factories remain readable but cannot be placed from the editor.

**Shared stock.** All players see the same warehouse. When two trains request the last crate, the Hub accepts only one transfer. A city showing **3 +1** has three wagonloads in stock and one inbound. The inbound wagon takes up space but becomes available for consumption only after unloading. The smile shows satisfaction. Demand and satisfaction do not change the freight rate.

**Scoring.** Assign players to locomotives to compare deliveries. Freight revenue goes to the player assigned at unloading. The Trains tab keeps each locomotive's total across drivers. Missed earnings from external carriers remain a shared statistic.

## What's new in Alpha12

- **Movement arrival** — the locomotive transfers to its reserved destination together with its orientation. Stopping during arrival or departure actions preserves the confirmed block.
- **Reed detection** — the destination contact applies the reserved orientation immediately, even before the Movement loop resumes.

## What's new in Alpha11

- **Experimental reversing-loop support** — route generation can distinguish departure and arrival reference directions across reversing track topology. Movement execution converts the selected layout direction into a decoder command using the locomotive's current orientation.
- **Locomotive orientation** — assign or correct the A-end orientation relative to the block's Forward direction; display it on locomotive panels, occupied blocks and Movement destination previews. Orientation is included in the saved block runtime state.
- **Route variants** — explicit physical route identifiers allow Movements to distinguish alternative paths with the same endpoints and departure direction.

Reversing-loop support is under development. Electrical polarity switching remains the responsibility of the layout hardware. A continuous route back to the same block still requires an intermediate stop. Test all routes and safety behavior before unattended operation.

### Checking saved routes

**CHECK** counts broken saved route references, missing block sensor bindings and address problems on turnouts, signals, level crossings and standalone sensors. Orange indicates address warnings. Red takes priority when a block or saved route reference is broken. Open the report to find the affected elements and routes.

On the main track plan, a yellow triangle marks a missing or invalid output address on a turnout, signal or level crossing, a missing or invalid standalone sensor address, or a block without a valid sensor binding. Hover over the triangle for details. Correct the address in the editor and the marker disappears. Ordinary track sections may have no sensor address. Temporarily unknown feedback from a configured sensor appears under **CHECK** without a missing-address marker.

In **Layout visibility**, use **Show layout warnings** just below **Show grid** to hide or restore the triangles on the main plan and the sequential movement map. The setting is on by default and saved in this browser. **CHECK** and route warning messages remain active either way.

**Start blocked** identifies the affected route and element. If a turnout on the selected path has no motor address, or a block on that path lacks a valid detector binding, the plan can still be saved and edited. The normal start button and the three-dot menu stay disabled. Correct the addresses in the layout editor, save the layout and check the card again. Missing signal outputs remain warnings. Address errors outside the chosen path do not disable it.

The Hub checks the actual route variant, including intermediate blocks, before departure. This also applies to Quick Route, station routes, saved movements and timetable actions. The server checks every leg of a sequence, including the approach and shuttle return, even with precision braking off. Hiding triangles does not bypass these checks. Stop and Abort remain available during an active run.

For a stale or missing route, open the editor and locate the highlighted route. Remove later rows if necessary, select the correct path again, restore the remaining rows and save. For a shuttle, check that the return follows the same track.

### Sequential route selection

The two **New** buttons open different editors. **+ New** keeps the original **Add route** workflow. **New** with the teal route icon opens the experimental track plan. Both save the same sequence format. Use the existing pencil button to edit a saved sequence in the original editor.

On the map, click a green-outlined starting block and then a green-outlined destination. The outline means a saved route is available. Actual occupancy and departure checks still apply at runtime. If several paths or directions match, the **Choose an alternative route** panel is highlighted in orange. Hover over the choices to preview each path and click one to confirm. Scroll to zoom, drag to pan and use the fit button to see the whole layout.

A yellow triangle on a turnout or block identifies an address problem. The red message in the route list explains why the train cannot start. A separate message identifies any path the preview cannot draw in full.

Each selected visit gets a number, including a return to the same block. Intermediate blocks on a route do not get numbers. Click a number or a list row to edit that visit's wait. A fixed wait of zero still stops the train. Use **Undo** or the trash icon on the last manually added card to remove that selection. **Shuttle** adds the return in purple and shares intermediate waits with the outbound visits. **Repeat** is available for closed sequences and shuttles.

Choose **Add route** to select a complete route. Each subsequent picker locks the origin to the previous destination. Each row shows the full path, including the origin, intermediate blocks and destination. Replace or delete the last route to correct the path. Waiting times can be changed at any stop. Expand the saved sequence to see each full path. Lime marks the current route, orange marks a wait, and earlier routes fade as the train progresses.

Choose **Pass through** at a junction only when both paths form a single continuous route without a reversal. Otherwise use a fixed stop (0 seconds is allowed) or a random wait. Repeat is available when the last destination is the starting block.

## What's new in Alpha10

- **Built-in automatic operation with reed contacts** — Automatic Movements, Sequential Movements and timetable-controlled movements can use destination reed pulses for arrival confirmation and logical block transitions. **No user script is needed.** Select **Reed / Point** instead of continuous **Occupancy** feedback in the layout's automation settings.
- **Manual driving with reed feedback** — the Hub attempts to match reed arrivals to an assigned locomotive using the saved route graph, travel direction and current turnout states. Unmatched or ambiguous arrivals are reported. When simulating an automatic movement manually, trigger intermediate reed contacts in route order even at pass-through blocks. The unexpected-contact E-STOP dialog shows the detected block, the next expected sensor and the planned path when available.
- **Sensor safety checks** — unexpected or ambiguous reed triggers may result in an automatic safety E-STOP, including when a movement is active. Investigate the indicated sensor, block and assignment before resuming.
- **Optional route-based scripting** — generate an editable script from a saved, direction-aware route graph for custom automation. Scripts are **not required** for the built-in reed-based Movements, sequences or timetables.
- **Tracking and movement refinements** — improvements to block transitions, route handling, visual feedback and turnout lock indicators.

### Occupancy vs Reed / Point

Choose the detection mode in the layout's automation settings. **Both modes support the Hub's built-in automatic movement system; scripts are optional.**

- **Occupancy** — continuous block feedback allows the Hub to monitor physically detected occupancy throughout a movement.
- **Reed / Point** — momentary contacts confirm a train's arrival at a configured block. Automatic Movements, Sequential Movements and timetable-controlled movements use the saved route graph, turnout states and logical block reservations; the destination reed event confirms arrival and advances the block assignment. Manually driven locomotives can also be tracked when exactly one locomotive and valid route match the sensor event.

For example, an automatic A1 → B1 Movement can run using a reed sensor assigned to B1: the Hub manages the movement and records arrival when that sensor is triggered, **without a custom script**. Before operation, assign locomotives to their starting blocks, map block reed sensors, verify directions and turnouts, and test the route and safety behavior at low speed. Reed contacts do **not** prove continuous occupancy or physical clearance between pulses; logical free/reserved states depend on the accuracy of the layout and tracking.

### Gamepad control

Use a compatible Bluetooth or USB gamepad with the mobile control interface to drive locomotives, activate functions, stop trains, and operate available layout controls.

![DCCExpressHub Gamepad](doc/images/20261007_165630.jpg)

Configure button assignments on the **Gamepad** page. Settings are saved for the browser/device you use. Gamepad availability depends on your browser and controller.

### ROCO Z21 WLANMAUS newGen

![ROCO Z21 WLANMAUS newGen](doc/images/20261030_165356.jpg)

DCCExpressHub can act as a **Z21-compatible UDP server** for the **ROCO WLANMAUS newGen** handheld controller. Connect the WLANMAUS to the same Wi-Fi network as the Hub and configure its Z21 IP address to the computer running DCCExpressHub. Enable the **Z21 WLANMAUS** external device in the Hub (default UDP port **21105**). **Firewall:** Allow inbound **UDP port 21105** on the computer running DCCExpressHub (for example, in Windows Defender Firewall), and make sure the handheld can reach the Hub on the local network. Restrict this firewall rule to your trusted/private network.

The handheld can control locomotive speed, direction and functions, operate turnouts, and send track power and emergency-stop commands. Locomotive speed, direction, function states and turnout states are synchronized between the handheld and DCCExpressHub, so changes made from either interface can be reflected on the other.

The rotary knob increases speed when turned right, decreases it when turned left, and can change direction when pressed. The STOP button supports the WLANMAUS's configured **track power off** or **emergency stop** mode. This integration has been tested with a physical WLANMAUS newGen and DCC-EX command station; behavior with other hardware may vary.

### DCCExpress S88 Adapter for DCC-EX

![DCCExpress S88 Adapter for DCC-EX](doc/images/20261030_182549.jpg)

The [DCCExpress S88 Adapter](https://github.com/DCCExpress/DCCExpress-S88Adapter) adds **S88 / s88-N occupancy feedback** to a DCC-EX CommandStation-EX setup. An Arduino Uno-based adapter reads S88 feedback modules and makes their states available to DCC-EX through an I2C HAL driver. The command station then reports ordinary DCC-EX sensor events (`<Q>` / `<q>`), which DCCExpressHub can use for occupancy monitoring and automation. Direct USB serial feedback is also supported.

The adapter supports **up to 256 feedback inputs** (32 S88 bytes), with configurable I2C address and input count. It has been tested with **YaMoRC YD6016ES-CS** modules, including two chained 16-input modules.

**Important — 3.3 V ↔ 5 V level conversion:** The Arduino Uno adapter uses **5 V logic**, while many modern DCC-EX controllers use **3.3 V I2C logic**. Use a suitable **bidirectional I2C level shifter** between SDA/SCL (with a shared ground) unless the controller is explicitly 5 V tolerant. **Do not connect 5 V I2C signals directly to a non-5 V-tolerant 3.3 V controller.** Also check the s88-N bus supply: the tested YD6016ES-CS must not receive more than **5 V**, even though other s88-N devices may support different voltages.

For wiring, firmware and DCC-EX HAL installation, see the [S88 Adapter repository](https://github.com/DCCExpress/DCCExpress-S88Adapter).

## Supported protocols

DCCExpressHub supports DCC-EX, Z21, and LocoNet communication protocols on **Windows**, **Linux**, and **Android** (network connections only on Android), with transport-specific connection options. Select the protocol supported by your command station and connect the corresponding interface.

| Protocol / connection | Tested on (command stations) | Feedback | CV programming |
| --- | --- | --- | --- |
| **DCC-EX** — TCP/IP or USB/serial | DCC-EX (including EX-CSB1) | DCC-EX sensor reporting; optional S88 adapter | Service-track CV programming and supported operations-mode programming |
| **Z21 + R-BUS** — LAN/UDP | Roco z21 / Z21; YaMoRC YD7010 in Z21-compatible mode | R-BUS occupancy sensors, with configurable offset | Supported Z21 programming operations (subject to command station capabilities) |
| **LocoNet** — TCP (LBServer) | YaMoRC YD7010 with LocoNet server enabled | LocoNet occupancy feedback (including supported S88 modules), with configurable offset | Native LocoNet service-track CV reading/writing, locomotive POM, and accessory POM writing |
| **LocoNet** — USB/Serial (COM) | LocoNet-compatible serial interface (YaMoRC YD7010 USB configuration under evaluation) | Native LocoNet sensor feedback; serial interface and feedback compatibility depend on hardware | Native LocoNet service-track CV read/write, locomotive POM and accessory POM commands implemented; hardware validation pending |

### DCC-EX

Connect to a DCC-EX command station over **TCP/IP** or **USB/serial**. The HUB uses the DCC-EX command protocol for locomotive control, functions, turnouts, sensors, and supported CV programming.

For S88 / s88-N occupancy feedback, see the separate [DCCExpress S88 Adapter](https://github.com/DCCExpress/DCCExpress-S88Adapter) project.

### Z21 + R-BUS

Connect over the **Z21 LAN protocol (UDP)**. This profile supports Roco z21 / Z21 and the **YaMoRC YD7010** in Z21-compatible mode. Locomotive control, functions, turnouts, and accessories use the Z21 interface. Configure **R-BUS feedback** and its sensor offset in the connection settings.

The white z21 supports R-BUS; hardware variants and their available feedback interfaces differ. Do not assume that black Z21 CAN, S88, or LocoNet feedback is exposed through this R-BUS profile.

### Native LocoNet — TCP and USB/Serial

Connect to the **YaMoRC YD7010 LocoNet LBServer** over TCP (typically port **1234**, depending on configuration), or select **LocoNet Serial** with the relevant COM port and baud rate (for example, **COM16 @ 115200 baud** in the current test setup). Both transports carry LocoNet messages using separate transport drivers, not the Z21 UDP protocol. Opening the COM port alone does not confirm the interface's protocol compatibility.

The Hub controls **F0–F28** over LocoNet TCP and serial. F9–F28 require a command station that accepts immediate DCC packets (`OPC_IMM_PACKET`). Hardware verification on the YD7010 is pending. The Hub sends each group together (F9–F12, F13–F20, F21–F28). After connecting, the first command in a group can turn off functions the Hub has not yet observed. Flow treats unreported functions as unknown until the Hub sends or receives their state. The displayed state does not confirm that the decoder acted on the command.

The Hub also supports turnouts, basic accessories, extended signal aspects, LocoNet sensor feedback and native LocoNet CV programming. The Programming page includes the **Decoder Profile** reader. Service-mode programming requires the decoder to be connected to the command station's **isolated programming-track output**. Reading many CVs can take several minutes.

**LocoNet PROG reads** retry the same CV once by default if the station reports a missing read acknowledgement (ACK) or no decoder. The retry waits 1.2 seconds and shares the original 18-second response budget. The configuration key `LocoNet:ServiceReadAttempts` sets the total attempts per CV from 1 to 3. A timeout, abort or rejected command ends that request. Writes are never repeated automatically. If errors persist, check wheel-to-rail contact and the PROG wiring, then try the affected CV individually.

In the locomotive editor, a PROG batch waits 500 ms between requested CVs. It lists a missing ACK and continues after an isolated failure. Two consecutive missing ACKs or a missing decoder stop the scan. The address check must succeed before any requested operation starts. Only received values are saved.

Open **Read history** in the locomotive editor to search saved readings by date, filename, DCC address or mode. Each entry shows how many requested CVs were received. Select **Compare** to display the saved values alongside the current readings, or download the complete record as JSON. Deleting a record requires confirmation and leaves the decoder and its profile unchanged. History follows the locomotive even after an address change.

Star one reading to set the **Stored baseline** for that locomotive. The Hub remembers the selection by locomotive ID across restarts and DCC address changes. New reads and **Compare** leave the star in place. The selected and live columns show orange ↑ for higher values and teal ↓ for lower ones. A missing value appears as a dash and is excluded from comparison. Partial readings supply only their own CVs.

Click the star again to clear the selection. Deleting the starred reading also clears it. Without a star, the editor uses the saved profile for the current address if available. Otherwise it compares live values with the selected reading. Setting a baseline never writes to the decoder.

**Identify decoder** in the locomotive editor or the **Profile** tab reads CV8, CV7, CV65 and CV250. In the locomotive editor select PoM or PROG first. The Profile tab uses the isolated programming track and starts a fresh scan. Individual reads also update identification. The Hub looks up CV8 offline using the [NMRA manufacturer assignments](https://www.nmra.org/sites/default/files/standards/sandrp/DCC/S/appendix_a_s-9_2_2.pdf). The locomotive editor labels stored identification data and uses readings for the current address. Identify the decoder again after replacing it.

For ZIMO (CV8 = 145), the Hub combines CV7 and CV65 and looks up supported MS, MN and MX models by CV250. For example, CV250 = 2 and CV7/CV65 = 4/241 identify an MS480 running 4.241. The model code does not distinguish connector variants. On supported newer MS/MN firmware, reading CV839 separately adds the patch version. The linked [MS/MN manual](https://www.zimo.at/web2010/documents/MS-MN-Decoders_EN.pdf) and [MX reference](https://www.zimo.at/web2010/documents/cvliste_5.2021_EN.pdf) require internet access. Other manufacturers retain generic CV help and their raw CV7 version.

The locomotive CV editors protect CV7 and CV8 against writes, including special commands such as a CV8 factory reset. Once ZIMO is identified, they also protect CV65 and CV250–253, plus CV248/249 and CV839 where supported. The single-CV tools keep PoM and PROG identification separate. Read CV8 first when changing decoders. Accessory programming is independent.

**LocoNet PoM reads** require CV feedback on the main track. Seeing a locomotive address in RailCom live sensors confirms identification only. The Hub waits for the requested address and CV in programmer slot 124. It can repeat a missing read once or retry a busy response twice within a shared time limit. Writes are never retried automatically. If a batch stops, the error shows the attempt count and available ACK or unmatched RX frame. For a complete trace, open **Debug → Protocol Monitor** in a separate window before reading, select **LocoNet**, then use **Export JSON**.

In the locomotive editor, **Read multiple CVs** waits 750 ms between LocoNet PoM reads. A single missing CV is listed and the scan continues. Two consecutive timeouts, a final rejection, or a connection loss stop the scan. History keeps the values actually received. If a write times out, check the decoder before repeating it. A change to CV1 may already have taken effect.

**YaMoRC YD7010:** Choose **Z21 + R-BUS**, **native LocoNet TCP**, or **LocoNet Serial** according to the available interface and feedback bus. The LocoNet Serial implementation still requires end-to-end hardware verification. Their connection settings and sensor offsets are independent; do not enable both profiles for one connection unless you intentionally configured a supported arrangement.


## Installation

### Windows

**Requirements:** Windows 10 or 11 (64-bit), Microsoft Edge WebView2 Runtime, and network or USB access to your command station.

1. Open [GitHub Releases](https://github.com/DCCExpress/DCCExpressHub/releases).
2. Download the Windows package: `DCCExpressHub-<version>-win-x64.zip`.
3. Extract the ZIP into a writable folder.
4. Start `DCCExpressHub.Desktop.exe`.
5. Follow the initial setup to choose your command station and connection settings.

The Windows package includes the required .NET runtime. You do **not** need to install the .NET SDK.

Do not launch the application from inside the ZIP file. Alpha releases may be unsigned; if Windows SmartScreen displays a warning, verify the download came from the official Releases page.

Your application data is stored separately from the program files:

```text
%LOCALAPPDATA%\DCCExpressHub\workspace
```

The application can also be made available to other devices on your trusted local network.

### Linux

DCCExpressHub runs on Linux as a server. Open its interface from a browser on the computer or another device on your local network.

**Prebuilt server (experimental)** — Download the Linux x64 or ARM64 `.tar.gz` from [Releases](https://github.com/DCCExpress/DCCExpressHub/releases), extract it to a writable directory and run `bash start-hub.sh` there. The archive includes the .NET runtime and web UI. The setup menu uses `dialog`. Choose a workspace outside the installation directory, save the settings and exit the menu. Run `bash start-hub.sh --configure` to change them later. Keep access restricted to trusted devices.

#### Hub Manager on Linux and Raspberry Pi

**Chapter 22 · Linux & Raspberry Pi – Hub Manager** · [English](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#raspberry-pi) · [Deutsch](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=de#raspberry-pi) · [Magyar](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=hu#raspberry-pi)

On 64-bit Debian 13 or Raspberry Pi OS with systemd, sign in as the account that will run the Hub. Use a trusted local network. The Manager uses HTTP on port 8080, so keep it off the public internet.

```bash
wget -O install-manager.sh https://raw.githubusercontent.com/DCCExpress/DCCExpressHub/alpha16/install-manager.sh
sudo bash install-manager.sh
```

Open the address printed by the installer and enter the generated access key. **Overview** shows Hub controls, network access and system health. CPU usage appears after two samples. Memory, storage, CPU temperature (when available), uptime and load averages refresh every three seconds while this view is visible. **System performance** plots CPU usage, memory and temperature over 5, 15 or 60 minutes. Hover over a curve for the time and value. The Manager samples every three seconds even with the browser closed. History stays in RAM and clears when the Manager restarts. **Hub performance** tracks the main process of the Hub service separately. CPU usage is a share of all cores combined. Memory shows resident RAM (RSS) in MiB. PID, thread count and uptime identify the current run. Curves break when the process restarts. Open **Hub settings** for the command station or **Linux system** for logs and power controls.

Manager 1.0.7 measures both CPU percentages against the same elapsed time across all cores. On a four-core Pi, one continuously busy core represents 25%. The system estimate uses idle and I/O wait time and includes at least the CPU time measured for the Hub. Compare averages over the same time range while the Hub is running.

Under **Updates → Hub updates**, select **Check for Hub updates** to list releases with a Linux package for your machine, including alpha and beta versions. The latest compatible version is selected automatically. Choose a version to read its release notes or switch to an earlier release. **Advanced settings** also accepts a release tag or a DCCExpressHub GitHub release URL.

**Updating the Manager** — Install Manager 1.0.0 or later with the two commands above once. Sign in, open **Updates** (Manager 1.0.3 or later) and select **Check for updates** beside the Manager version. If a newer Manager is available, save your edits and select **Update Manager**. The browser reconnects automatically. The Hub keeps running. The Manager retains the previous installation and reverts to it if the new process fails its startup checks.

**Testing a local build** — In Manager 1.0.6 or later, open **Updates → Local Hub package**. Stop all trains, turn off track power, stop the Hub and back up your workspace. Select a trusted Linux archive from your computer (for example, `DCCExpressHub-0.1.0-alpha.16-linux-arm64.tar.gz` for a 64-bit Pi). Keep the original filename and paste the SHA-256 supplied by the builder. Select **Upload and install**. The Manager checks the checksum, version and CPU architecture and accepts up to 512 MiB. Start the Hub from **Overview** when ready. Local builds and GitHub releases have separate installation folders. **Restore previous installation** switches back to the previous software and settings, but does not restore workspace data.

From Manager 1.0.8, a temporary connection failure or gateway timeout triggers one retry after a second. If the Manager tag search still fails, the updater checks the same repository's general tag list. Both paths use the same version and checksum checks. If GitHub is unavailable or rate-limits requests, try again later.

Manager versions follow separate `manager-vX.Y.Z` tags. The updater checks the installer against the SHA-256 digest at the same GitHub commit and extracts only Manager application files. Changes to Linux permissions or the service launcher can still require the terminal installer.

The Manager shows the server's IP address. When the Hub is running with network access enabled, scan the QR code from a phone on the same network or select **Open Hub**. Both use the Hub's IP address and HTTP port, so the phone does not need to resolve a `.local` name.

The **Linux system** card controls the entire host. Stop the Hub first, then confirm **Restart Linux** or **Shut down Linux**. The installer grants the installing account passwordless sudo for these two specific systemctl commands. Keep the Manager access key private.

With **Hub Alpha 16 and Manager 1.0.6**, a Raspberry Pi can also show **Shut down Pi** on the Hub home page. Save your changes and stop all trains first. **Power OFF + shut down** requests track power off before shutdown. **Shut down Pi only** leaves track power unchanged. Keep access to the Hub on a trusted network.

For a manually extracted **Alpha 16** package, run `bash start-hub.sh --config` as your regular user. Follow the prompts and choose manual startup (`bash start-hub.sh`) or the user service (`hub status`, `hub start`, `hub stop`, `hub restart`, `hub config`). The Alpha 15 example below uses the older menu.

Choose the command station settings, install and press **Start**. Stop trains and turn off track power before restarting or stopping the Hub. Stop the Hub before changing versions. Back up your workspace first. Restoring a previous installation switches the program and configuration back, leaving shared workspace data unchanged.

#### USB serial access on Linux

For **DCC-EX Serial** or **LocoNet Serial**, the Linux account running the Hub needs read and write access to the serial device. TCP connections skip this step. Sign in as the Hub service account on the Linux host and use the actual device from **Hub settings → Serial device**. See [section 22.5](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en#raspberry-pi-step-5) for an example.

```bash
ls -lL /dev/ttyACM0
id -nG
```

On Debian and Raspberry Pi OS, the device group is usually `dialout`. If the listing shows that group and it is missing from your account, run the following command. An administrator can replace `"$(id -un)"` with the Hub account name when running it from a different account.

```bash
sudo usermod -aG dialout "$(id -un)"
```

For a manual launch, log out completely and sign back in. Manager user services can survive logout. After saving your work, stopping trains, switching off track power and stopping the Hub, reboot the Linux host to refresh service permissions. Verify group membership with `id -nG` and check the connection in the Hub.

#### Manual Raspberry Pi installation (64-bit)

For manual installation without Manager, this example uses the published Alpha 15 package. On Debian or Raspberry Pi OS, check that `dpkg --print-architecture` prints `arm64`. Stop any previous Hub instance. The prebuilt server runs without a separate .NET SDK, Node.js, npm or Git installation.

```bash
cd "$HOME"
wget https://github.com/DCCExpress/DCCExpressHub/releases/download/alpha15/DCCExpressHub-0.1.0-alpha.15-linux-arm64.tar.gz
tar -xzf DCCExpressHub-0.1.0-alpha.15-linux-arm64.tar.gz
cd DCCExpressHub-0.1.0-alpha.15-linux-arm64
mkdir -p "$HOME/dccexpress-workspace"
DCCEXPRESS_CONTENT_ROOT="$HOME/dccexpress-workspace" bash start-hub.sh
```

1. Install `dialog` if prompted. Select your command station and connection. For a first check without hardware, leave DCC-EX TCP at `127.0.0.1:2560`. A disconnected station is expected in this case.
2. Choose **Web server → Mode → Server** for access on your trusted LAN. Keep port **5174**. Check **Workspace** and select **Save settings**, then **Exit**.
3. Keep the terminal open. Run `hostname -I` in another terminal to find the Pi's address. Open `http://<Pi-IP>:5174` on the same network, replacing `<Pi-IP>` with that address.
4. Stop the Hub with Ctrl+C. For later starts, run `bash start-hub.sh` in the extracted folder. Use `bash start-hub.sh --configure` to change settings.

On a Linux x64 PC, replace `linux-arm64` with `linux-x64` in the download, extraction and directory names. A 32-bit OS cannot run these packages.

#### Build from source

Building requires Linux (x64 or ARM64), Git, .NET 10 SDK, Node.js 20.19+ or 22.12+, and npm. Debian 12 (x64) is a tested environment for the source installation.

#### Quick Start

```bash
git clone https://github.com/DCCExpress/DCCExpressHub.git
cd DCCExpressHub
git switch main
./run-linux.sh --build
./run-linux.sh
```

On first launch, choose your command station and enter its connection details when prompted.

To change the saved Linux configuration later (command station, connection settings, HTTP port, or workspace), run:

```bash
./run-linux.sh --configure
```

This opens the interactive configuration menu and starts the backend after saving. To open **only the configuration menu**, without launching the backend, use:

```bash
./run-linux-config.sh
```

The configuration is saved locally in `desktop/DCCExpressHub.Net/.env.linux`. To display the current configuration without starting the backend:

```bash
./run-linux.sh --show
```

The interactive menu uses the `dialog` utility and requires a terminal.

To update:

```bash
git pull
./run-linux.sh
```

### Installing prerequisites on Debian / Ubuntu

If Git, .NET 10, Node.js and npm are not installed yet, follow the instructions for your distribution below. Then return to the Quick Start commands above.

#### Debian 12 / 13

Install the basic tools and Microsoft package repository:

```bash
sudo apt update
sudo apt install -y curl wget git ca-certificates

source /etc/os-release
wget https://packages.microsoft.com/config/debian/$VERSION_ID/packages-microsoft-prod.deb -O packages-microsoft-prod.deb
sudo dpkg -i packages-microsoft-prod.deb
rm packages-microsoft-prod.deb
```

Install the .NET 10 SDK:

```bash
sudo apt update
sudo apt install -y dotnet-sdk-10.0
```

Install Node.js 22 LTS and npm:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

#### Ubuntu 24.04 or newer

Install Git, curl, .NET 10, then Node.js 22 LTS:

```bash
sudo apt update
sudo apt install -y curl git ca-certificates dotnet-sdk-10.0

curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

For Ubuntu 22.04, enable the Ubuntu .NET backports repository first:

```bash
sudo apt update
sudo apt install -y curl git ca-certificates software-properties-common
sudo add-apt-repository -y ppa:dotnet/backports
sudo apt update
sudo apt install -y dotnet-sdk-10.0

curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

Verify the required tools:

```bash
dotnet --version
node --version
npm --version
git --version
```

## Notes

Route generation requires exactly one **Direction** element across the entire layout. Replace a straight track with it and rotate the green Forward arrow with **R**. You can save an unfinished layout without a valid graph. Only connected tracks inherit the reference direction.

- Use the **emergency stop** controls whenever immediate intervention is needed.
- Automatic operation depends on correct layout configuration, sensor feedback, turnout states and locomotive assignments. Reed/point events alone do not guarantee a free block. Always test routes on your railway before leaving movements unattended.
- This is **alpha software**. Features and supported hardware behavior may change, and issues may still occur.

## Links

- [Download releases](https://github.com/DCCExpress/DCCExpressHub/releases)
- [Project website](https://dccexpress.github.io/DCCExpressHubWeb/?lang=en)
- [DCC-EX](https://dcc-ex.com/)
- [DCCExpress S88 Adapter](https://github.com/DCCExpress/DCCExpress-S88Adapter)

## Credits & acknowledgements

Thank you to the railway enthusiasts, developers, artists and documentation authors who shared their work and helped us build DCCExpressHub.

- **Railway control.** The [DCC-EX command reference](https://dcc-ex.com/mkdocs-test/reference/serial-commands/serial-command-list/), [NMRA standards](https://www.nmra.org/) and [JMRI DecoderPro profiles](https://github.com/JMRI/JMRI/tree/master/xml/decoders) informed our command and decoder tools.
- **Automation.** [JMRI Warrant](https://decoderpro.jmri.org/help/en/package/jmri/jmrit/logix/SpeedChanges.shtml) inspired our approach to speed profiles and braking. [React Flow](https://reactflow.dev/) powers the visual automation editor.
- **Community.** Thanks to everyone who tested trains on their layouts, reported issues and suggested improvements.

Explore the [full credits](CREDITS.md), [technical references](CREDITS.md#standards-and-documentation), [artwork attribution](CREDITS.md#graphics) and [third-party license notices](THIRD_PARTY_NOTICES.md).

## Trademarks

**LocoNet®** is a registered trademark of Digitrax, Inc. **Z21**, **z21**, **ROCO**, **FLEISCHMANN**, **DCC-EX**, and **YaMoRC** are trademarks or names of their respective owners. DCCExpressHub is an independent project and is not affiliated with or endorsed by these owners.

## License

See [LICENSE](LICENSE) for license information.
