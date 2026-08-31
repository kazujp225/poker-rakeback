#!/usr/bin/env bash

set -euo pipefail

build_next() {
  if [[ -n "${RENDER:-}" && -n "${XDG_CACHE_HOME:-}" ]]; then
    if [[ -d "${XDG_CACHE_HOME}/next" ]]; then
      echo "Restoring cached .next/cache"
      mkdir -p .next
      rsync -a "${XDG_CACHE_HOME}/next/" .next/cache/
    else
      echo "No cached .next/cache found"
    fi

    npm run build:next

    if [[ -d ".next/cache" ]]; then
      echo "Saving .next/cache"
      mkdir -p "${XDG_CACHE_HOME}/next"
      rsync -a .next/cache/ "${XDG_CACHE_HOME}/next/"
    fi
  else
    npm run build:next
  fi
}

# M-22: Next はビルドのたびに next-env.d.ts / tsconfig.json を書き戻す。
# ノイズ差分に紛れて本物の設定変更が見落とされるため、ビルド後に戻す。
restore_generated_declarations() {
  if git rev-parse --git-dir >/dev/null 2>&1; then
    git checkout -- next-env.d.ts tsconfig.json 2>/dev/null || true
  fi
}

build_next
restore_generated_declarations
