#!/bin/sh
set -eu

export PATH="/run/current-system/sw/bin:/etc/profiles/per-user/${USER:-$(id -un)}/bin:/nix/var/nix/profiles/default/bin:${PATH:-}"

if command -v t3code-nix >/dev/null 2>&1; then
  exec t3code-nix "$@"
fi

SCRIPT_DIR="$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)"
exec bash "$SCRIPT_DIR/run-desktop.sh" "$@"
