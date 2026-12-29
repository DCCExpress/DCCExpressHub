#!/usr/bin/env bash
# Run as a normal Linux user. No real service, permissions or hardware are touched.
set -euo pipefail
root=$(cd -- "$(dirname -- "$0")/../.." && pwd)
(( EUID != 0 )) || { echo 'Run this test without sudo.' >&2; exit 1; }
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
export HOME="$scratch/home" TERM=xterm
export PATH="$HOME/bin:/usr/bin:/bin"
unset DCCEXPRESS_CONTENT_ROOT DCCEXPRESS_HTTP_URL
export work="$scratch/Hub 100%"
backend="$work/desktop/DCCExpressHub.Net"
unit="$HOME/.config/systemd/user/dccexpresshub.service"
mkdir -p "$HOME/bin" "$backend"
cp "$root/tools/start-hub.sh" "$root/run-linux-config.sh" "$work/"
printf '#!/bin/sh\necho "$DCCEXPRESS_CONTENT_ROOT" >> "$HOME/foreground"\n' > "$backend/DCCExpressHub.Net"
chmod +x "$backend/DCCExpressHub.Net"
cat > "$HOME/bin/systemctl" <<'STUB'
#!/bin/bash
echo "$*" >> "$HOME/calls"
case "$*" in
    '--user is-active --quiet dccexpresshub.service') test -e "$HOME/running" ;;
    '--user show -p WorkingDirectory --value dccexpresshub.service') echo "$work" ;;
    '--user start dccexpresshub.service') touch "$HOME/running" ;;
    '--user stop dccexpresshub.service') rm -f "$HOME/running" ;;
esac
STUB
cat > "$HOME/bin/sudo" <<'STUB'
#!/bin/bash
[[ $* == '-n -k -ll /usr/bin/systemctl --no-block poweroff' ]] || exit 99
echo 'Options: !authenticate'
STUB
printf '#!/bin/sh\necho yes\n' > "$HOME/bin/loginctl"
printf '#!/bin/sh\ntest "$#" = 0 || exit 1\necho dccexpress.local\n' > "$HOME/bin/hostname"
chmod +x "$HOME"/bin/*
cd "$HOME"
unset INVOCATION_ID
profile="$backend/.env.linux"
launcher="$work/start-hub.sh"
configure() {
    printf '%s\n' "$@" | bash "$launcher" --config > "$HOME/output"
}
# Missing answers and explicit cancellation must not save or install anything.
bash "$launcher" --config </dev/null 2>/dev/null > "$HOME/output"
configure 1 localhost 2560 n y 5174 '' y n 2>/dev/null
test ! -e "$unit"
test ! -e "$profile"
test ! -e "$HOME/calls"
test ! -d "$HOME/dccexpress-workspace"

# First launch detects missing settings and starts in the foreground without a service.
printf '%s\n' 1 localhost 2560 n y 5174 '' n y | bash "$launcher" > "$HOME/output"
test -d "$HOME/dccexpress-workspace"
test -s "$profile"
test ! -e "$unit"
test ! -e "$HOME/calls"
grep -Fxq "$HOME/dccexpress-workspace" "$HOME/foreground"
bash "$launcher" </dev/null > "$HOME/output"
test "$(wc -l < "$HOME/foreground")" = 2

# Missing storage must never silently become a new empty layout at boot.
mv "$HOME/dccexpress-workspace" "$HOME/old"
rc=0
bash "$launcher" --service </dev/null 2>/dev/null || rc=$?
test "$rc" = 78
test ! -d "$HOME/dccexpress-workspace"
printf '%s\n' 2 /dev/ttyACM1 n n 5180 '~/workspace test' n y | bash "$launcher" > "$HOME/output"
grep -Fq 'Workspace unavailable' "$HOME/output"
test -d "$HOME/workspace test"
(source "$profile"; [[ $DccEx__SerialPort == /dev/ttyACM1 && $DCCEXPRESS_HTTP_URL == http://127.0.0.1:5180 ]])

# Invalid answers cause another prompt. Switching profiles keeps unrelated options.
echo 'export CUSTOM_OPTION=kept' >> "$profile"
configure 9 3 z21.local 0 21105 65376 5 y 65536 5174 '' n y
(source "$profile"; [[ $Z21__Host == z21.local && $Z21__RBusOffset == 5 && $CUSTOM_OPTION == kept ]])
configure 4 ln.local 1234 12 n y 5174 '' n y
(source "$profile"; [[ $LocoNet__Host == ln.local && $LocoNet__SensorOffset == 12 ]])
configure 5 /dev/ttyUSB2 42 n y 5174 '' n y
(source "$profile"; [[ $LocoNet__SerialPort == /dev/ttyUSB2 && $LocoNet__SensorOffset == 42 ]])
configure '' '' '' '' '' '' '' '' ''
(source "$profile"; [[ $LocoNet__SerialPort == /dev/ttyUSB2 && $DCCEXPRESS_CONTENT_ROOT == "$HOME/workspace test" ]])
test ! -e "$unit"
test ! -e "$HOME/calls"
mv "$profile" "$HOME/saved-only"
configure 1 localhost 2560 n y 5174 '' y y
grep -Fq 'Hub: http://dccexpress.local:5174' "$HOME/output"
test -f "$HOME/running"
test "$(command -v hub)" = "$HOME/bin/hub"
grep -Fq 'WorkingDirectory=' "$unit"
grep -Fq '100%%' "$unit"
grep -Fxq -- '--user enable dccexpresshub.service' "$HOME/calls"
if grep -aq '^Raspberry Pi' /proc/device-tree/model 2>/dev/null; then
    grep -Fxq 'Environment=DCCEXPRESS_PI_SHUTDOWN=1' "$unit"
else
    grep -Fxq 'Environment=DCCEXPRESS_PI_SHUTDOWN=0' "$unit"
fi
hub status
grep -Fxq -- '--user --no-pager status dccexpresshub.service' "$HOME/calls"
hub stop
test ! -e "$HOME/running"
hub start
test -f "$HOME/running"
printf '%s\n' '' '' '' '' '' '' '' y y | hub config > "$HOME/output"
grep -Fxq -- '--user restart dccexpresshub.service' "$HOME/calls"
hub restart
test "$(grep -c -- '--user restart ' "$HOME/calls")" = 2
if hub invalid 2>/dev/null; then exit 1; fi
printf '#!/bin/sh\necho other-tool\n' > "$HOME/bin/hub"
printf '#!/bin/sh\nexit 1\n' > "$HOME/bin/hostname"
configure 1 localhost 2560 n y 5174 '' y y
grep -Fq 'Hub: http://localhost:5174' "$HOME/output"
test "$(hub)" = other-tool
test -x "$HOME/.config/dccexpresshub/hub"
echo 'Linux Hub configuration and service commands PASS'
