#!/usr/bin/env bash
# Builds the WebAssembly core for the web app into src/lib/wasm/.
# Needs: rustup target add wasm32-unknown-unknown, and wasm-bindgen-cli in the version of the
# wasm-bindgen crate (cargo install wasm-bindgen-cli --version <version> --locked).
set -euo pipefail
cd "$(dirname "$0")/.."

cargo build -p photowrench-wasm --target wasm32-unknown-unknown --profile wasm-release
wasm-bindgen --target web --out-dir src/lib/wasm \
  target/wasm32-unknown-unknown/wasm-release/photowrench_wasm.wasm
