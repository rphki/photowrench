#!/usr/bin/env bash
# Builds the WebAssembly core for the web app into src/lib/wasm/.
# Needs: rustup target add wasm32-unknown-unknown, and wasm-bindgen-cli in the version of the
# wasm-bindgen crate (cargo install wasm-bindgen-cli --version <version> --locked).
set -euo pipefail
cd "$(dirname "$0")/.."

cargo build -p photowrench-wasm --target wasm32-unknown-unknown --profile wasm-release
wasm-bindgen --target web --out-dir src/lib/wasm \
  target/wasm32-unknown-unknown/wasm-release/photowrench_wasm.wasm

# The page imports the .wasm file once (`?url`) and hands its URL to the worker. Without the
# glue's default `new URL("…_bg.wasm", import.meta.url)`, Vite does not emit a second copy for
# the worker bundle.
sed -i.bak "s|module_or_path = new URL('photowrench_wasm_bg.wasm', import.meta.url);|throw new Error('photowrench_wasm: pass the .wasm URL to init()');|" \
  src/lib/wasm/photowrench_wasm.js
rm -f src/lib/wasm/photowrench_wasm.js.bak
grep -q "pass the .wasm URL" src/lib/wasm/photowrench_wasm.js
