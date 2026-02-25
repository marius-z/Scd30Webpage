# legacy build script, kept for reference but no longer used in the build process

#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FQBN="${FQBN:-arduino:samd:nano_33_iot}"
INSTALL_MISSING="${INSTALL_MISSING:-1}"
BUILD_DIR="${BUILD_DIR:-$PROJECT_DIR/.arduino-cli-build}"

log() {
  printf '[build] %s\n' "$1"
}

generate_assets() {
  log "Generating web assets"
  if ! command -v npm >/dev/null 2>&1; then
    printf 'ERROR: npm is required to generate web assets.\n' >&2
    exit 1
  fi

  if [[ ! -d "$PROJECT_DIR/node_modules" ]]; then
    log "Installing npm dependencies"
    npm --prefix "$PROJECT_DIR" install
  fi

  npm --prefix "$PROJECT_DIR" run generate:web-assets
}

ensure_arduino_cli() {
  if ! command -v arduino-cli >/dev/null 2>&1; then
    printf 'ERROR: Neither a successful PlatformIO build nor arduino-cli is available.\n' >&2
    exit 1
  fi
}

install_arduino_requirements() {
  if [[ "$INSTALL_MISSING" != "1" ]]; then
    log "Skipping Arduino requirements installation (INSTALL_MISSING=$INSTALL_MISSING)"
    return
  fi

  local core_missing=0
  local needs_index_update=0
  local missing_libs=()
  local required_libraries=(
    "SparkFun SCD30 Arduino Library"
    "WiFiNINA"
  )

  if arduino-cli core list | grep -Eq '^arduino:samd[[:space:]]'; then
    log "Arduino core already installed: arduino:samd"
  else
    log "Arduino core missing: arduino:samd"
    core_missing=1
    needs_index_update=1
  fi

  for lib in "${required_libraries[@]}"; do
    if arduino-cli lib list | grep -Fq "$lib"; then
      log "Arduino library already installed: $lib"
    else
      log "Arduino library missing: $lib"
      missing_libs+=("$lib")
      needs_index_update=1
    fi
  done

  if [[ "$needs_index_update" -eq 0 ]]; then
    log "Arduino requirements already satisfied"
    return
  fi

  log "Updating Arduino index for missing requirements"
  arduino-cli core update-index

  if [[ "$core_missing" -eq 1 ]]; then
    log "Installing Arduino core: arduino:samd"
    arduino-cli core install arduino:samd
  fi

  for lib in "${missing_libs[@]}"; do
    log "Installing Arduino library: $lib"
    arduino-cli lib install "$lib"
  done
}

run_arduino_cli_build() {
  ensure_arduino_cli
  install_arduino_requirements

  log "Building with Arduino CLI (workspace sketch)"
  arduino-cli compile \
    --fqbn "$FQBN" \
    --build-path "$BUILD_DIR" \
    --build-property "compiler.c.extra_flags=-I$PROJECT_DIR/include -I$PROJECT_DIR/src" \
    --build-property "compiler.cpp.extra_flags=-I$PROJECT_DIR/include -I$PROJECT_DIR/src" \
    "$PROJECT_DIR"

  log "Arduino CLI build succeeded"
}

main() {
  generate_assets

  local hasPioBuildSucceeded=0
  if command -v pio >/dev/null 2>&1; then
    if pio run -d "$PROJECT_DIR"; then
      log "PlatformIO build succeeded"
      hasPioBuildSucceeded=1
    else
      log "PlatformIO build failed, using Arduino CLI fallback"
    fi
  else
    log "PlatformIO not found, using Arduino CLI fallback"
  fi

  if [[ "$hasPioBuildSucceeded" -ne 1 ]]; then
    run_arduino_cli_build
  fi
}

main "$@"
