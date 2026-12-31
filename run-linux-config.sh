#!/usr/bin/env bash
# Terminal setup shared by source builds and the self-contained Linux release.
set -Eeuo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$ROOT/desktop/DCCExpressHub.Net/.env.linux"
WEB_ROOT="$ROOT/web-ui/dist"
[[ -f "$ENV_FILE" ]] && source "$ENV_FILE"
protocol="${CommandCenter__Protocol:-dccex}"
case "$protocol" in
  dccex|dcc-ex|tcp)
    [[ "${DccEx__Transport:-Tcp}" == Serial ]] && protocol=serial || protocol=tcp ;;
  yamorc7010) protocol=z21 ;; # legacy profiles are not new choices
  z21|serial|loconet|loconet-serial) ;;
  *) protocol=tcp ;;
esac
declare -A s=(
  [tcp_host]="${DccEx__Host:-127.0.0.1}" [tcp_port]="${DccEx__Port:-2560}"
  [serial]="${DccEx__SerialPort:-/dev/ttyACM0}"
  [z21_host]="${Z21__Host:-127.0.0.1}" [z21_port]="${Z21__Port:-21105}"
  [rbus]="${Z21__RBusOffset:-0}"
  [ln_host]="${LocoNet__Host:-127.0.0.1}" [ln_port]="${LocoNet__LbServerPort:-1234}"
  [ln_serial]="${LocoNet__SerialPort:-/dev/ttyUSB0}"
  [ln_offset]="${LocoNet__SensorOffset:-0}"
  [workspace]="${DCCEXPRESS_CONTENT_ROOT:-$HOME/dccexpress-workspace}"
)
url="${DCCEXPRESS_HTTP_URL:-http://0.0.0.0:5174}"
mode=server; http_port=5174
if [[ "$url" =~ ^http://(127\.0\.0\.1|0\.0\.0\.0):([0-9]+)$ ]]; then
  [[ "${BASH_REMATCH[1]}" == 127.0.0.1 ]] && mode=local
  http_port="${BASH_REMATCH[2]}"
fi

cancel() { printf '\nSetup canceled. No settings saved.\n' >&2; exit 2; }
trap cancel INT TERM HUP

ask() {
  printf '%s [%s]: ' "$1" "$2"
  IFS= read -r answer || cancel
  answer=${answer:-$2}
}

yes_no() {
  local hint='y/N'
  if [[ $2 == y ]]; then hint='Y/n'; fi
  while true; do
    printf '%s [%s] ' "$1" "$hint"
    IFS= read -r answer || cancel
    answer=${answer:-$2}
    case ${answer,,} in
      y|yes|i|igen) answer=y; return ;;
      n|no|nem) answer=n; return ;;
      *) echo 'Enter y or n.' ;;
    esac
  done
}

number() {
  while true; do
    ask "$1" "$2"
    if [[ $answer =~ ^[0-9]{1,5}$ ]] && (( 10#$answer >= $3 && 10#$answer <= $4 )); then
      answer=$((10#$answer))
      return
    fi
    printf 'Enter a number from %s to %s.\n' "$3" "$4"
  done
}

network() {
  local prefix=$1
  while true; do
    ask 'Command station IP or hostname' "${s[${prefix}_host]}"
    if [[ -n $answer && $answer != *[[:space:]]* && $answer != */* ]]; then break; fi
    echo 'Enter an IP address or hostname without a URL or spaces.'
  done
  s[${prefix}_host]=$answer
  number "$2 port" "${s[${prefix}_port]}" 1 65535
  s[${prefix}_port]=$answer
}

serial_device() {
  local key=$1 file
  local -a devices=()
  for file in /dev/serial/by-id/* /dev/ttyACM* /dev/ttyUSB*; do
    [[ -e $file ]] || continue
    devices+=("$file")
    printf '  %s. %s\n' "${#devices[@]}" "$file"
  done
  while true; do
    ask 'Serial device path or number' "${s[$key]}"
    if [[ $answer =~ ^[0-9]{1,5}$ ]] && (( 10#$answer > 0 && 10#$answer <= ${#devices[@]} )); then
      answer=${devices[10#$answer-1]}
    fi
    if [[ $answer == /* ]]; then s[$key]=$answer; return; fi
    echo 'Enter a device path such as /dev/ttyUSB0 or a listed number.'
  done
}

protocol_label() {
  case "${1:-$model}" in
    tcp) printf 'DCC-EX TCP' ;;
    serial) printf 'DCC-EX Serial' ;;
    yd7010) printf 'LAN - YaMoRC YD7010 (LocoNet TCP + Z21 telemetry)' ;;
    yd7010-serial) printf 'USB - YaMoRC YD7010 (LocoNet)' ;;
    z21-white) printf 'LAN - Roco z21 White + R-BUS' ;;
    z21) printf 'LAN - Roco Z21 + R-BUS' ;;
    loconet) printf 'LocoNet TCP' ;;
    loconet-serial) printf 'LocoNet Serial' ;;
  esac
}
connection_summary() {
  case "$protocol" in
    tcp) printf 'DCC-EX TCP (%s:%s)' "${s[tcp_host]}" "${s[tcp_port]}" ;;
    serial) printf 'DCC-EX Serial (%s)' "${s[serial]}" ;;
    z21) printf 'Z21 + R-BUS (%s:%s UDP)' "${s[z21_host]}" "${s[z21_port]}" ;;
    loconet) printf 'LocoNet TCP (%s:%s)' "${s[ln_host]}" "${s[ln_port]}" ;;
    loconet-serial) printf 'LocoNet Serial (%s)' "${s[ln_serial]}" ;;
  esac
}
connection_test() {
  local host port device
  case "$protocol" in
    tcp) host="${s[tcp_host]}"; port="${s[tcp_port]}" ;;
    loconet) host="${s[ln_host]}"; port="${s[ln_port]}" ;;
    serial) device="${s[serial]}" ;;
    loconet-serial) device="${s[ln_serial]}" ;;
  esac
  if [[ -n "${device:-}" ]]; then
    if [[ -e "$device" && -r "$device" && -w "$device" ]]; then
      echo "$(protocol_label): Serial device accessible: $device (protocol not verified)."
    else echo "$(protocol_label): Serial device missing/inaccessible: $device"; fi
  elif command -v timeout >/dev/null 2>&1; then
    if timeout 3 bash -c 'exec 3<>/dev/tcp/"$1"/"$2"' _ "$host" "$port" 2>/dev/null; then
      echo "$(protocol_label): TCP socket open: $host:$port (protocol not verified)."
    else echo "$(protocol_label): TCP connection failed: $host:$port"; fi
  else echo 'TCP test requires the standard timeout command.'; fi
}
known_key() {
  case "$1" in
    DCCEXPRESS_HTTP_URL|DCCEXPRESS_CONTENT_ROOT|DCCEXPRESS_WEB_ROOT|Layout__ModelScale|CommandCenter__Profile|CommandCenter__Protocol|DccEx__Transport|DccEx__Host|DccEx__Port|DccEx__SerialPort|DccEx__BaudRate|Z21__Host|Z21__Port|Z21__RBusOffset|LocoNet__Host|LocoNet__LbServerPort|LocoNet__SensorOffset|LocoNet__LbServerFeedback|LocoNet__BinaryFeedback|LocoNet__BinaryPort|LocoNet__SerialPort|LocoNet__SerialBaudRate|LocoNet__SerialFeedback) return 0 ;;
    *) return 1 ;;
  esac
}
put() { printf 'export %s=%q\n' "$1" "$2" >> "$temp_env"; }
save_settings() {
  mkdir -p -- "${s[workspace]}"
  local temp_env line key backup
  mkdir -p -- "$(dirname -- "$ENV_FILE")"
  temp_env="$(mktemp "$(dirname -- "$ENV_FILE")/.env.linux.tmp.XXXXXX")"
  chmod 600 "$temp_env"
  if [[ -f "$ENV_FILE" ]]; then
    while IFS= read -r line || [[ -n "$line" ]]; do
      if [[ "$line" =~ ^[[:space:]]*(export[[:space:]]+)?([A-Za-z_][A-Za-z0-9_]*)[[:space:]]*= ]]; then
        key="${BASH_REMATCH[2]}"
        known_key "$key" && continue
      fi
      printf '%s\n' "$line" >> "$temp_env"
    done < "$ENV_FILE"
    backup="$ENV_FILE.bak.$(date +%Y%m%d-%H%M%S-%N)"
    cp -p -- "$ENV_FILE" "$backup"
  fi
  put DCCEXPRESS_HTTP_URL "http://$([[ "$mode" == local ]] && printf 127.0.0.1 || printf 0.0.0.0):$http_port"
  put Layout__ModelScale "$model_scale"
  put CommandCenter__Profile "$model"
  put DCCEXPRESS_CONTENT_ROOT "${s[workspace]}"
  put DCCEXPRESS_WEB_ROOT "$WEB_ROOT"
  if [[ $protocol == loconet* && -n ${LocoNet__BinaryPort:-} ]]; then
    put LocoNet__BinaryPort "$LocoNet__BinaryPort"
  fi
  case "$protocol" in
    tcp) put CommandCenter__Protocol dccex; put DccEx__Transport Tcp; put DccEx__Host "${s[tcp_host]}"; put DccEx__Port "${s[tcp_port]}" ;;
    serial) put CommandCenter__Protocol dccex; put DccEx__Transport Serial; put DccEx__SerialPort "${s[serial]}"; if [[ -n ${DccEx__BaudRate:-} ]]; then put DccEx__BaudRate "$DccEx__BaudRate"; fi ;;
    z21) put CommandCenter__Protocol z21; put Z21__Host "${s[z21_host]}"; put Z21__Port "${s[z21_port]}"; put Z21__RBusOffset "${s[rbus]}" ;;
    loconet) put CommandCenter__Protocol loconet; put LocoNet__Host "${s[ln_host]}"; put LocoNet__LbServerPort "${s[ln_port]}"; put LocoNet__SensorOffset "${s[ln_offset]}"; put LocoNet__LbServerFeedback "${LocoNet__LbServerFeedback:-false}"; put LocoNet__BinaryFeedback "${LocoNet__BinaryFeedback:-false}" ;;
    loconet-serial) put CommandCenter__Protocol loconet-serial; put LocoNet__SerialPort "${s[ln_serial]}"; put LocoNet__SerialBaudRate "${LocoNet__SerialBaudRate:-115200}"; put LocoNet__SerialFeedback true; put LocoNet__SensorOffset "${s[ln_offset]}"; put LocoNet__LbServerFeedback "${LocoNet__LbServerFeedback:-false}"; put LocoNet__BinaryFeedback "${LocoNet__BinaryFeedback:-false}" ;;
  esac
  mv -f -- "$temp_env" "$ENV_FILE"
}

printf '\nDCCExpressHub Linux setup\nPress Enter to keep a value. Ctrl+C cancels setup.\n\nCommand station\n'
protocols=(tcp serial z21 loconet loconet-serial yd7010 yd7010-serial z21-white)
model=$protocol
case "${CommandCenter__Profile:-}:$protocol" in
  yd7010:loconet|yd7010-serial:loconet-serial|z21-white:z21) model=$CommandCenter__Profile ;;
esac
default_choice=1
for i in "${!protocols[@]}"; do
  if [[ $model == "${protocols[i]}" ]]; then default_choice=$((i+1)); fi
  printf '  %d. %s\n' "$((i+1))" "$(protocol_label "${protocols[i]}")"
done
number 'Select command station' "$default_choice" 1 "${#protocols[@]}"
model=${protocols[answer-1]}
case "${Layout__ModelScale:-H0}" in
  TT) scale_choice=2 ;;
  N) scale_choice=3 ;;
  *) scale_choice=1 ;;
esac
scales=(H0 TT N)
number 'Model scale (1. H0 1:87, 2. TT 1:120, 3. N 1:160)' "$scale_choice" 1 3
model_scale=${scales[answer-1]}
case "$model" in
  yd7010) protocol=loconet ;;
  yd7010-serial) protocol=loconet-serial ;;
  z21-white) protocol=z21 ;;
  *) protocol=$model ;;
esac
case "$protocol" in
  tcp) network tcp TCP ;;
  serial) serial_device serial ;;
  z21)
    network z21 UDP
    number 'R-BUS offset' "${s[rbus]}" 0 65375
    s[rbus]=$answer ;;
  loconet|loconet-serial)
    if [[ $protocol == loconet ]]; then network ln TCP; else serial_device ln_serial; fi
    number 'Sensor offset' "${s[ln_offset]}" 0 61439
    s[ln_offset]=$answer ;;
esac
if [[ $protocol != z21 ]]; then
  yes_no 'Test the connection now?' n
  if [[ $answer == y ]]; then connection_test; fi
fi

printf '\nWeb server\n'
lan=y
if [[ $mode == local ]]; then lan=n; fi
yes_no 'Allow access from the local network?' "$lan"
if [[ $answer == y ]]; then mode=server; else mode=local; fi
number 'HTTP port' "$http_port" 1 65535
http_port=$answer

while true; do
  ask 'Workspace directory' "${s[workspace]}"
  case "$answer" in
    '~/'*) answer="$HOME/${answer:2}" ;;
    /*) ;;
    *) echo 'Use an absolute directory or a path starting with ~/.'; continue ;;
  esac
  if [[ -e $answer && ( ! -d $answer || ! -w $answer || ! -x $answer ) ]]; then
    echo 'Choose a writable directory.'
    continue
  fi
  s[workspace]=$answer
  break
done

printf '\n%s\nWeb server: %s, port %s\nWorkspace: %s\n' "$(connection_summary)" "$mode" "$http_port" "${s[workspace]}"
service=n
if [[ ${1:-} == --service-choice ]]; then
  if grep -aq '^Raspberry Pi' /proc/device-tree/model 2>/dev/null; then
    echo 'The service lets anyone with local access to the Hub shut down this Pi.'
  fi
  if [[ -e "$HOME/.config/systemd/user/dccexpresshub.service" ]]; then
    echo 'Stop all trains before restarting. Choosing no leaves the existing service unchanged.'
    yes_no 'Use this installation for the Hub service and restart it now?' n
  else
    yes_no 'Run the Hub as a service now and at every boot?' n
  fi
  service=$answer
fi
yes_no 'Save these settings?' y
if [[ $answer != y ]]; then cancel; fi
save_settings
echo 'Settings saved.'
# The release launcher owns service installation. Source builds only save settings.
if [[ $service == y ]]; then exit 11; fi
