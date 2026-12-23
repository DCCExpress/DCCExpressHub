#!/usr/bin/env bash
# Launcher for the self-contained Linux release archive.
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
settings=desktop/DCCExpressHub.Net/.env.linux
if [[ ${1:-} == --configure || ! -f $settings ]]; then
    bash ./run-linux-config.sh
fi
source "$settings"
export DCCEXPRESS_WEB_ROOT="$PWD/web-ui/dist"
printf 'Hub HTTP address: %s\n' "$DCCEXPRESS_HTTP_URL"
exec ./desktop/DCCExpressHub.Net/DCCExpressHub.Net
