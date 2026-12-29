#!/usr/bin/env bash
set -euo pipefail
# TEMPLATE
[[ ${bundled:-0} == 1 ]] || { echo 'Build install-manager.sh with npm run build:manager in web-ui.' >&2; exit 1; }
umask 077
if (( EUID != 0 )) || [[ -z ${SUDO_USER:-} || $SUDO_USER == root ]]; then
    echo "Use sudo bash install-manager.sh from your Hub account." >&2
    exit 1
fi
if ! python3 -c 'import sys,tarfile; assert sys.version_info >= (3,11) and hasattr(tarfile,"data_filter")' 2>/dev/null || [[ ! -s /etc/ssl/certs/ca-certificates.crt ]]; then
    apt-get update
    apt-get install -y python3 ca-certificates
fi
python3 -c 'import sys,tarfile; assert sys.version_info >= (3,11) and hasattr(tarfile,"data_filter")'
[[ $SUDO_UID =~ ^[0-9]+$ && $SUDO_UID == "$(id -u "$SUDO_USER")" ]]
rule="/etc/sudoers.d/dccexpress-manager-$SUDO_UID"
tmp="$(mktemp /etc/sudoers.d/.dccexpress-manager.XXXXXX)"
trap 'rm -f -- "$tmp"' EXIT
printf '#%s ALL=(root) NOPASSWD: /usr/bin/systemctl --no-block reboot, /usr/bin/systemctl --no-block poweroff\n' "$SUDO_UID" > "$tmp"
chmod 0440 "$tmp"
/usr/sbin/visudo -cf "$tmp"
mv -fT "$tmp" "$rule"
trap - EXIT
loginctl enable-linger "$SUDO_USER"
systemctl start "user@$SUDO_UID.service"
sudo -H -u "$SUDO_USER" env XDG_RUNTIME_DIR="/run/user/$SUDO_UID" /bin/bash -se <<'SETUP'
set -euo pipefail
umask 077
base="$HOME/.local/share/dccexpress-manager"
mkdir -p "$base" "$HOME/.config/systemd/user"
cd "$base"
build="$(mktemp -d "$base/manager-build.XXXXXXXX")"
cd "$build"
# EMBED
cd "$base"
mv -fT "$build/supervisor.py" supervisor.py
printf '%s\n' "${build##*/}" > "$build.pointer"
mv -fT "$build.pointer" manager-current
if [[ ! -s token ]]; then
    python3 -c 'import secrets; print(secrets.token_urlsafe(24))' > token
fi
cat > "$HOME/.config/systemd/user/dccexpress-manager.service" <<'UNIT'
[Unit]
Description=DCCExpress Hub Manager
[Service]
ExecStart=/usr/bin/python3 -I %h/.local/share/dccexpress-manager/supervisor.py
Restart=on-failure
RestartSec=5
# sudo needs setuid for the two fixed systemctl commands above.
UMask=0077
[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable dccexpress-manager.service
systemctl --user restart dccexpress-manager.service
sleep 1
systemctl --user is-active --quiet dccexpress-manager.service
host=$(hostname 2>/dev/null || true)
host=${host%%.*}
if [[ -n $host && $host != localhost ]]; then host="$host.local"; else host=localhost; fi
printf 'http://%s:8080/  [%s]\nAccess key: ' "$host" "$(hostname -I 2>/dev/null || true)"
cat token
SETUP
