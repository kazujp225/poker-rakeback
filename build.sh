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

build_next
