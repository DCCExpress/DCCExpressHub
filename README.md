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

**Version: 0.1.0-alpha.14**

**User guide · v0.1.0-alpha.14** — [English](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=en) · [Deutsch](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=de) · [Magyar](https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=hu)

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

If the Resume safety check fails, the train stays paused. Traffic control and the locomotive card show the blocking sensor address when available. Once the condition clears, request Resume again.

> **Automatic Movements and train tracking work in both Occupancy and Reed / Point mode — no scripts required.** Occupancy sensors provide continuous block feedback. In **Reed / Point** mode, the Hub uses momentary contacts together with the saved route graph, locomotive assignments and block reservations to run built-in automatic movements and track train arrivals. A reed pulse does **not** continuously prove that a block is free: correct sensor-to-block mapping, turnout states, direction and logical reservations remain essential. Test routes and safety behavior carefully before unattended operation.

![DCCExpressHub screenshot](doc/images/DccExpressHub-2026-10-07%20170732.png)

## Features

- **Locomotive control** — speed, direction, and functions.
- **Turnouts and signals** — operate accessories from the control panel or track layout.
- **Visual layout editor** — create and manage your model railway track plan.
- **Occupancy and train tracking** — track manually driven and automated trains with continuous occupancy sensors or Reed / Point contacts.
- **City Economy** — share warehouse stock across devices, split freight between destinations and compare player earnings.
- **[Shunting puzzle](#playing-the-shunting-puzzle)** — rearrange real wagons to match a target order and track your time, pulls and coupling operations.
- **Routes and automatic movements** — automate movements with occupancy or reed contacts, without writing scripts. Type in either From or To to see matching routes immediately. Use both fields to narrow the list. Sequential movements reuse the previous destination as the next start block.
- **Timetables** — schedule automatic operations.
- **Flows and scripts** — set up event-driven automation; generate a starter script from a saved route graph.
- **Sound** — use audio announcements and other event-driven actions.
- **Decoder programming** — read and write supported CVs.
- **External devices** — DCCExpress S88 Adapter and ROCO Z21 WLANMAUS newGen handheld integration.
- **Gamepad control** — use compatible Bluetooth or USB controllers.
- **Multiple devices** — access the same railway from PCs, tablets, and phones.

## What's new in Alpha14

- Build a sequence by choosing each route from the graph. The next leg starts at the previous destination. Check the full block path to distinguish routes with the same endpoints.
- In the timetable, add a From–To action even if the workspace has no scripts or saved Movements.

- In Flow Editor, select Train Event → `enter` and a specific block or the Block resource type to detect entry into a controlled movement's destination. This fires once per leg, independently of any extra Arrived conditions or delay. Use `arrived` for confirmed arrival. Unscoped inputs keep their previous behavior.

- Precision braking uses calibrated cruising speeds and direction-specific stopping positions. Check train lengths, block lengths and calibration before automatic movements.
- SwitchMan shows the locomotive holding a turnout reservation. The flow editor supports dragging event and action nodes onto the canvas.
- The locomotive decoder dialog supports CV ranges, saved readings and bit editing. Main-track reads require compatible feedback.
- The home page includes credits and offline license notices.

## Games introduced in Alpha13

### Choosing a game

Open the **gamepad** in the layout toolbar and select **City Economy**, **Shunting puzzle** or **Timetable**. In **Layout visibility**, toggle **Show labels** and **Show City Economy cards** independently of buildings without stopping the game. The Games tab in the side panel shows the selected controls. Use **Choose game** to switch. The browser remembers your selection locally. Switching panels does not stop a running timetable.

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

In **Games → Timetable**, use **Edit timetable** on a PC to schedule a From–To route, a sequence or a script. You can add a row without an existing script or Movement. For From–To, click **…** to select a route. For a test, jump to just before the first departure, start the timetable and check that FastClock is advancing. A departure at `08:15` follows FastClock. A delay of `+00:02:00` fires two real minutes after starting the timetable, even if FastClock is paused.

**Finish** stops new scheduled departures for all clients. Check running scripts, movements and the clock separately.

### Using a tablet as a browser client

On the same local network, open the Hub's server address including its port in a browser such as Fully Kiosk Browser. Use the Hub computer's LAN address instead of localhost. Drag with one finger to pan and pinch with two to zoom. The track canvas keeps its native resolution throughout the gesture and saves the view when you release. In City Economy, tap crates and wagons to transfer cargo.

### Driving through a reversing loop

Assign the locomotive to its starting block and select its orientation relative to the block's Forward direction. Save the route graph after changing track directions. If a route enters the next block with the opposite reference direction, the Hub updates the locomotive's orientation on confirmed arrival. The decoder can keep driving in the same direction. Two successive reference changes restore the original orientation.

For manual driving, enable train tracking and check the [detection mode](#occupancy-vs-reed--point). In Reed / Point mode, the destination pulse must identify a unique block and a matching locomotive. Check the starting assignment, direction and turnout positions if tracking cannot identify the train. A repeated pulse at the current block should leave its orientation unchanged.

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

### Sequential route selection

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

The HUB supports locomotive control and functions, turnouts, basic accessories, extended signal aspects, LocoNet sensor feedback, and native LocoNet CV programming. The Programming page includes the **Decoder Profile** reader. Service-mode programming requires the decoder to be connected to the command station's **isolated programming-track output**. Reading many CVs can take several minutes.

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

**Building from source** requires Linux (x64 or ARM64), Git, .NET 10 SDK, Node.js 20.19+ or 22.12+, and npm. Debian 12 (x64) is a tested environment for the source installation.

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

For DCC-EX USB/serial connections on Debian-based systems, you may need to grant serial-port access:

```bash
sudo usermod -aG dialout $USER
```

Log out and back in for the group change to take effect.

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

## Contributors

| [![Ervin Jung](https://avatars.githubusercontent.com/u/10694715?s=64&v=4)](https://github.com/jungervin) | [![Codex](https://avatars.githubusercontent.com/u/267193182?s=64&v=4)](https://github.com/codex) |
| :---: | :---: |
| [Ervin Jung](https://github.com/jungervin) | [OpenAI Codex](https://github.com/codex) |
| Project maintainer · Railway design and testing | AI coding assistant · Implementation, tests and documentation |

[View the contribution history](https://github.com/DCCExpress/DCCExpressHub/graphs/contributors)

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
