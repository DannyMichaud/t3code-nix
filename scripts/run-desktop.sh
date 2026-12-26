#!/usr/bin/env bash
set -euo pipefail

# shellcheck source=./dev-profile.sh
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/dev-profile.sh"

ROOT_DIR="$(t3code_root_dir)"
DEV_PROFILE_PATH="$(t3code_dev_profile_path)"
BUILD_STAMP_FILE="apps/desktop/dist-electron/.build-stamp"
FORWARD_ARGS=()

t3code_desktop_artifacts_stale() {
  local artifact source
  local artifacts=(
    "apps/desktop/dist-electron/boot.cjs"
    "apps/desktop/dist-electron/main.cjs"
    "apps/desktop/dist-electron/preload.cjs"
    "apps/server/dist/bin.mjs"
    "$BUILD_STAMP_FILE"
  )
  local sources=(
    "package.json"
    "pnpm-lock.yaml"
    "pnpm-workspace.yaml"
    "tsconfig.base.json"
    "apps/desktop/package.json"
    "apps/desktop/src"
    "apps/server/package.json"
    "apps/server/src"
    "apps/web/package.json"
    "apps/web/src"
    "apps/web/index.html"
    "packages"
  )

  if [[ ! -f "apps/server/dist/client/index.html" ]] && [[ ! -f "apps/web/dist/index.html" ]]; then
    return 0
  fi

  for artifact in "${artifacts[@]}"; do
    if [[ ! -f "$artifact" ]]; then
      return 0
    fi
  done

  # Compare sources against the post-build stamp and ignore build-generated files
  # (like AnnotationStyles.generated.ts) that are written during the build itself.
  for source in "${sources[@]}"; do
    if [[ -f "$source" && "$source" -nt "$BUILD_STAMP_FILE" ]]; then
      return 0
    fi

    if [[ -d "$source" ]] && [[ -n "$(
      find "$source" \
        \( -name node_modules -o -name dist -o -name dist-electron -o -name .vite-plus -o -name .turbo \) -prune -o \
        -type f ! -name '*.generated.ts' ! -name '*.tsbuildinfo' -newer "$BUILD_STAMP_FILE" -print -quit
    )" ]]; then
      return 0
    fi
  done

  return 1
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --cwd)
      if [[ -z "${2:-}" ]]; then
        echo "Missing value for --cwd" >&2
        exit 1
      fi
      export T3CODE_DESKTOP_CWD="$2"
      shift 2
      ;;
    --auto-bootstrap-project-from-cwd)
      export T3CODE_DESKTOP_AUTO_BOOTSTRAP_PROJECT_FROM_CWD=1
      shift
      ;;
    --no-auto-bootstrap-project-from-cwd)
      export T3CODE_DESKTOP_AUTO_BOOTSTRAP_PROJECT_FROM_CWD=0
      shift
      ;;
    *)
      FORWARD_ARGS+=("$1")
      shift
      ;;
  esac
done

if [[ -z "${T3CODE_DESKTOP_RUN_INNER:-}" ]]; then
  t3code_ensure_dev_profile "$ROOT_DIR" "$DEV_PROFILE_PATH"
  export T3CODE_DESKTOP_RUN_INNER=1
  exec nix develop "$DEV_PROFILE_PATH" --command bash "$ROOT_DIR/scripts/run-desktop.sh" "${FORWARD_ARGS[@]}"
fi

cd "$ROOT_DIR"

if t3code_desktop_artifacts_stale; then
  echo "Building D3 Code desktop runtime artifacts"
  pnpm exec vp run --filter @t3tools/web --filter @t3tools/desktop --filter t3 build
  touch "$BUILD_STAMP_FILE"
fi

export T3CODE_DEVICE_SCALE_FACTOR="${T3CODE_DEVICE_SCALE_FACTOR:-1.25}"
export T3CODE_CLERK_STORAGE_DIR="${T3CODE_CLERK_STORAGE_DIR:-$HOME/.t3/userdata/clerk}"
if [[ -z "${T3CODE_DESKTOP_LAUNCHER_PATH:-}" ]]; then
  export T3CODE_DESKTOP_LAUNCHER_PATH="$ROOT_DIR/scripts/open-desktop.sh"
fi

echo "Launching D3 Code desktop from built artifacts"
exec node "$ROOT_DIR/apps/desktop/scripts/start-electron.mjs" "${FORWARD_ARGS[@]}"
