DCCExpressHub Alpha 16 installation and build instructions

Version: 0.1.0-alpha.16
Branch: alpha16

Versioning:
- VERSION is the authoritative release version.
- web-ui/package.json and web-ui/package-lock.json must match VERSION.
- The Android display version and desktop wwwroot/version.json must match VERSION.
- build-desktop.ps1 generates web-ui/dist/version.json from VERSION and copies the
  built web UI to desktop/DCCExpressHub.Net/wwwroot.
- The planned .NET and Android prerelease tag is alpha16.
  Tags beginning with v trigger a separate firmware workflow.

Windows desktop:
- .\build-desktop.ps1 -Configuration Release -Publish
- Output: dist/desktop/DCCExpressHub-0.1.0-alpha.16-win-x64.zip

Linux:
- Build the standalone Alpha 16 Manager installer from web-ui with npm ci and npm run build:manager.
  The generated install-manager.sh at the repository root includes the web UI and Python server.
- Manager versions are independent of VERSION. Set hub-manager/version.json, build and commit
  the generated install-manager.sh and hub-manager/manifest.json together with the sources.
  Run python3 -B -m unittest discover -s hub-manager. After verification, publish a lightweight
  manager-vX.Y.Z tag pointing directly to that commit. Do not reuse published version numbers.
  Format 1 updates leave supervisor.py and the Linux service unchanged.
- Raspberry Pi (64-bit) and Linux PC installation:
  https://github.com/DCCExpress/DCCExpressHub#raspberry-pi-64-bit
- bash ./run-linux.sh --build (on Linux, with the alpha16 branch checked out)
- Prebuilt Linux x64 and ARM64 archives include the .NET runtime.
  Extract the archive and run bash start-hub.sh from its directory.

Android:
- Experimental .NET 10 / MAUI app; network command-station connections only.
- ApplicationVersion = 16, ApplicationDisplayVersion = 0.1.0-alpha.16.

Embedded firmware build targets (Sunton ESP32-S3 8048S043):
- sunton-8048s043-dccex
- sunton-8048s043-z21
- sunton-8048s043-yamorc7010
These three targets are listed in the release-hub.yml workflow.
Other ESP32 boards are not official release targets.

External Devices:
- DCCExpress S88 Adapter, ROCO Z21 WLANMAUS newGen and gamepad support.
