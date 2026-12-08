#!/usr/bin/env bash
# Can this host open a real AgentPanel window? Not a Cursor ACP test.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "DISPLAY=${DISPLAY:-unset}"
echo "WAYLAND_DISPLAY=${WAYLAND_DISPLAY:-unset}"

if [[ -d .tools/gui-sysroot ]]; then
  echo "note: .tools/gui-sysroot is a known gdk-pixbuf PNG dead end; ignore it (docs/DESKTOP_SMOKE.md)"
fi

if [[ -z "${DISPLAY:-}" && -z "${WAYLAND_DISPLAY:-}" ]]; then
  echo "no display; skip Tauri/Broadway/sysroot and run ACP only after a real desktop host exists"
  exit 2
fi

echo "display present; use npm run tauri:dev or a packaged agent-os on this host"
