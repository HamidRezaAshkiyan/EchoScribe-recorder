#!/bin/bash
# Build the vendored TinyASR single-threaded engine from source (no network).
set -euo pipefail
cd "$(dirname "$0")"
root=$PWD
export LC_ALL=C TZ=UTC
# Cargo's crate metadata can depend on the source path even when rustc
# remaps debug/source locations. Use a fixed, private staging directory
# so F-Droid and release CI compile the same files at the same path.
stage=/tmp/echoscribe-tinyasr-build
if ! (umask 077 && mkdir "$stage"); then
  echo "Cannot create $stage; remove an abandoned build or wait for the current build." >&2
  exit 1
fi
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/upstream/web/wasm"
cp -R upstream/src upstream/Cargo.toml upstream/LICENSE upstream/README.md "$stage/upstream/"
cp -R upstream/web/wasm/src upstream/web/wasm/Cargo.toml upstream/web/wasm/Cargo.lock "$stage/upstream/web/wasm/"
export CARGO_ENCODED_RUSTFLAGS="-C"$'\x1f'"target-feature=+simd128"$'\x1f'"--remap-path-prefix=$stage=/src/echoscribe"
export CARGO_TARGET_DIR="$stage/target"
cd "$stage/upstream/web/wasm"
cargo +1.100.1 build --offline --locked --release --target wasm32-unknown-unknown
install -m 0644 "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/tinyasr_web.wasm" "$root/docs/tinyasr.wasm"
