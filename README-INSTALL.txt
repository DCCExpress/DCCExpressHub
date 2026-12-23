DCCExpressHub Alpha14 release setup

Version: 0.1.0-alpha.14
Branch: alpha14

Versioning:
- VERSION is the authoritative release version.
- web-ui/package.json and web-ui/package-lock.json must match VERSION.
- The Android display version is synchronized for Alpha14.
- build-desktop.ps1 generates web-ui/dist/version.json from VERSION and copies the
  built web UI to desktop/DCCExpressHub.Net/wwwroot.
- The .NET and Android prerelease uses the alpha14 tag on main.
  Tags beginning with v trigger a separate firmware workflow.

Windows desktop:
- .\build-desktop.ps1 -Configuration Release -Publish
- Output: dist/desktop/DCCExpressHub-0.1.0-alpha.14-win-x64.zip

Linux:
- .\run-linux.sh --build (on Linux, with the alpha14 branch checked out)
- Prebuilt Linux x64 and ARM64 archives include the .NET runtime.
  Extract the archive and run bash start-hub.sh from its directory.

Android:
- Experimental .NET 10 / MAUI app; network command-station connections only.
- ApplicationVersion = 14; ApplicationDisplayVersion = 0.1.0-alpha.14.

Embedded firmware build targets (Sunton ESP32-S3 8048S043):
- sunton-8048s043-dccex
- sunton-8048s043-z21
- sunton-8048s043-yamorc7010
These three targets are listed in the release-hub.yml workflow.
Other ESP32 boards are not official release targets.

External Devices in Alpha14:
- DCCExpress S88 Adapter, ROCO Z21 WLANMAUS newGen and gamepad support.
