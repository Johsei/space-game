#!/usr/bin/env bash
# After changes in core/ or bindings/: builds the WASM package and hands it to the app.
set -e
cd "$(dirname "$0")/../../bindings/sim-ffi/js"
mkdir -p ../../../target
npm run build > ../../../target/wasm.log 2>&1 || { tail -30 ../../../target/wasm.log; exit 1; }
cd ../../../app && npm run -s sync-core
