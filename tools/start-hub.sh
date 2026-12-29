#!/usr/bin/env bash
# Launcher for the self-contained Linux release archive.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
settings=desktop/DCCExpressHub.Net/.env.linux

fail() { echo "$*" >&2; exit 1; }

install_pi_permission() {
    # Query the exact rule without running it, even when sudo has cached a password.
    if LC_ALL=C sudo -n -k -ll /usr/bin/systemctl --no-block poweroff 2>/dev/null |
        grep -Eq '(!authenticate|NOPASSWD:)'; then
        return
    fi
    echo 'Administrator permission is needed once to allow only Pi shutdown.'
    sudo /bin/sh -eu -c '
        case "$1" in ""|*[!0-9]*) exit 1;; esac
        rule=/etc/sudoers.d/dccexpresshub-$1
        tmp=$(mktemp /etc/sudoers.d/.dccexpresshub.XXXXXX)
        trap "rm -f -- $tmp" EXIT
        printf "#%s ALL=(root) NOPASSWD: /usr/bin/systemctl --no-block poweroff\n" "$1" > "$tmp"
        chmod 0440 "$tmp"
        /usr/sbin/visudo -cf "$tmp"
        ln -T "$tmp" "$rule"
    ' sh "$UID" || fail 'Ask an administrator to install the Pi shutdown permission for this account.'
}

setup_user_bus() {
    if [[ -S /run/user/$UID/bus ]]; then
        export XDG_RUNTIME_DIR="/run/user/$UID"
        unset DBUS_SESSION_BUS_ADDRESS
    fi
}

# This command always addresses the calling user's service, even after "su".
hub_command() {
    cat <<'HUB'
#!/usr/bin/env bash
# DCCExpressHub service manager
set -eu
if (( EUID == 0 )); then
    echo 'Run hub as the Hub user, without sudo.' >&2
    exit 1
fi
export XDG_RUNTIME_DIR="/run/user/$UID"
unset DBUS_SESSION_BUS_ADDRESS
unit=dccexpresshub.service
case ${1:-status} in
    start|stop|restart) exec systemctl --user "$1" "$unit" ;;
    status) exec systemctl --user --no-pager status "$unit" ;;
    config|--config)
        dir=$(systemctl --user show -p WorkingDirectory --value "$unit")
        [[ $dir == /* && -f $dir/start-hub.sh ]] || { echo 'Hub installation not found.' >&2; exit 1; }
        exec /bin/bash "$dir/start-hub.sh" --config ;;
    *) echo 'Usage: hub [start|stop|restart|status|config]' >&2; exit 2 ;;
esac
HUB
}

install_hub_command() {
    local existing dir tmp
    existing=$(command -v hub || true)
    if [[ -n $existing && -f $existing ]] && hub_command | cmp -s - "$existing"; then
        return
    fi
    # Prefer a user bin directory already on PATH. Do not replace an unrelated hub command.
    for dir in "$HOME/.local/bin" "$HOME/bin"; do
        if [[ -z $existing && :$PATH: == *":$dir:"* && ! -e $dir/hub && ! -L $dir/hub ]]; then
            mkdir -p -- "$dir"
            tmp=$(mktemp "$dir/.hub.XXXXXX")
            hub_command > "$tmp"
            chmod 755 "$tmp"
            mv -T -- "$tmp" "$dir/hub"
            return
        fi
    done
    if [[ -z $existing && :$PATH: == *:/usr/local/bin:* && ! -e /usr/local/bin/hub && ! -L /usr/local/bin/hub ]]; then
        echo 'Installing the hub command in /usr/local/bin.'
        if hub_command | sudo /bin/sh -eu -c '
            tmp=$(mktemp /usr/local/bin/.dccexpresshub.XXXXXX)
            trap "rm -f -- $tmp" EXIT
            cat > "$tmp"
            chmod 0755 "$tmp"
            ln -T "$tmp" /usr/local/bin/hub
        '; then
            return
        fi
    fi
    # A new login may add ~/.local/bin to PATH. Keep existing commands intact.
    dir="$HOME/.local/bin"
    manager='~/.local/bin/hub'
    if [[ -n $existing || -e $dir/hub || -L $dir/hub ]]; then
        dir="$HOME/.config/dccexpresshub"
        manager='~/.config/dccexpresshub/hub'
    fi
    mkdir -p -- "$dir"
    tmp=$(mktemp "$dir/.hub.XXXXXX")
    hub_command > "$tmp"
    chmod 755 "$tmp"
    mv -T -- "$tmp" "$dir/hub"
    echo "The short name hub is unavailable. Use $manager instead."
}

install_service() {
    [[ -r $settings && -x desktop/DCCExpressHub.Net/DCCExpressHub.Net ]] ||
        fail 'Save the configuration and check the Linux archive first.'
    local dir="$HOME/.config/systemd/user" name=dccexpresshub.service pi=0
    local unit="$dir/$name" manager=hub running=0
    [[ $PWD != *$'\n'* && $PWD != *$'\r'* && $PWD != *\\* ]] || fail 'Use a simpler installation path.'
    setup_user_bus
    systemctl --user show-environment >/dev/null || fail 'Log in directly as the Hub user and try again.'
    if systemctl --user is-active --quiet "$name"; then
        running=1
        if [[ $action == confirmed && ! -e $unit ]]; then
            fail 'Another Hub service is running. Stop it before changing the installation.'
        fi
    fi
    if grep -aq '^Raspberry Pi' /proc/device-tree/model 2>/dev/null; then
        pi=1
    fi
    if [[ $action != confirmed ]]; then
        if ((pi)); then echo 'Anyone on your local network with access to the Hub will be able to shut down this Pi.'; fi
        if [[ -e $unit || $running == 1 ]]; then echo 'This replaces the service and restarts the Hub. Stop all trains first.'; fi
        read -r -p 'Install the hub command and start the Hub now and at boot? [y/N] ' answer
        [[ ${answer,,} == y || ${answer,,} == yes ]] || exit 0
    fi
    if ((pi)); then install_pi_permission; fi
    local user
    user=$(id -un)
    if [[ $(loginctl show-user "$user" -p Linger --value) != yes ]]; then
        loginctl enable-linger "$user" || sudo /usr/bin/loginctl enable-linger "$user"
    fi

    install_hub_command
    mkdir -p -- "$dir"
    if [[ -e $unit ]]; then cp -p -- "$unit" "$unit.bak.$(date +%Y%m%d-%H%M%S)"; fi
    local tmp
    tmp=$(mktemp "$dir/.hub.XXXXXX")
    cat > "$tmp" <<EOF
[Unit]
Description=DCCExpressHub

[Service]
WorkingDirectory=${PWD//%/%%}
Environment=DCCEXPRESS_PI_SHUTDOWN=$pi
ExecStart=/bin/bash ./start-hub.sh --service
RestartPreventExitStatus=78
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
EOF
    mv -T -- "$tmp" "$unit"
    systemctl --user daemon-reload
    systemctl --user enable "$name"
    if ((running)); then
        systemctl --user restart "$name"
    else
        systemctl --user start "$name"
    fi
    echo 'Hub service installed. It will start automatically at boot.'
    echo "$manager status | $manager stop | $manager start | $manager restart | $manager config"
    source "$settings"
    local host
    host=$(hostname 2>/dev/null || true)
    host=${host%%.*}
    if [[ -n $host && $host != localhost ]]; then host="$host.local"; else host=localhost; fi
    printf 'Hub: %s\n' "${DCCEXPRESS_HTTP_URL/0.0.0.0/$host}"
}

case ${1:-} in
    --config|--install-service|--configure|--service|'') ;;
    *) fail 'Usage: bash start-hub.sh [--config]' ;;
esac
action=${1:-}
if (( EUID == 0 )); then
    if [[ ${SUDO_UID:-} =~ ^[1-9][0-9]*$ ]]; then
        exec /usr/bin/sudo -H -u "#$SUDO_UID" -- /bin/bash "$PWD/start-hub.sh" "$@"
    fi
    fail 'Run the Hub as a regular user, without sudo.'
fi

# Check in a subshell so an old profile cannot leak into a newly selected protocol.
workspace_ready() (
    [[ -r $settings ]] || exit 1
    source "$settings" || exit 1
    [[ -d ${DCCEXPRESS_CONTENT_ROOT:-} && -w ${DCCEXPRESS_CONTENT_ROOT:-} && -x ${DCCEXPRESS_CONTENT_ROOT:-} ]]
)

if [[ $action == --config || $action == --configure ]] || ! workspace_ready; then
    if [[ $action == --service || ( -z $action && -n ${INVOCATION_ID:-} && ! -t 0 ) ]]; then
        echo 'Hub settings or workspace unavailable. Check the storage and run hub config.' >&2
        exit 78
    fi
    if [[ -z $action && -f $settings ]]; then
        echo 'Workspace unavailable. Check the storage before creating a new workspace.'
    fi
    rc=0
    bash ./run-linux-config.sh --service-choice || rc=$?
    case $rc in
        0)
            if [[ $action == --config || $action == --install-service ]]; then
                if [[ -e "$HOME/.config/systemd/user/dccexpresshub.service" ]]; then
                    echo 'The existing service was left unchanged.'
                else
                    printf 'To start the Hub manually, run bash %q\n' "$PWD/start-hub.sh"
                fi
                exit 0
            fi ;;
        2) exit 0 ;;
        11) action=confirmed ;;
        *) exit "$rc" ;;
    esac
fi
if [[ $action == --install-service || $action == confirmed ]]; then
    install_service
    exit 0
fi
source "$settings"
export DCCEXPRESS_WEB_ROOT="$PWD/web-ui/dist"
printf 'Hub HTTP address: %s\n' "$DCCEXPRESS_HTTP_URL"
exec ./desktop/DCCExpressHub.Net/DCCExpressHub.Net
