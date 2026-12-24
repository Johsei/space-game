#!/usr/bin/env bash
# What the CI checks before a merge, in parallel; about five minutes. Prints only results and failures, ends with 1 if
# anything failed. `core` as argument: only the Rust part. `full`: with all browser tests, as at night (20 minutes more).
# After changes in core/ or bindings/ first run tools/dev/wasm.sh, or the app tests the old core.
cd "$(dirname "$0")/../.." || exit 1
how=quick; [ "$1" = full ] && how=full
log=target/check; mkdir -p "$log"; : > "$log/failed"
run() { # name, command
  if bash -c "$2" > "$log/$1.log" 2>&1; then echo "ok      $1"
  else echo "FAILED  $1 ($log/$1.log)"; echo "$1" >> "$log/failed"; grep -E "FAILED|panicked|^error|error TS|not ok" -A4 "$log/$1.log" | head -30; fi
}
if [ "$1" != core ]; then
  run node "cd bindings/sim-ffi/js && npm test" &
  run server "cd server && npm run typecheck && npm test" &
  { run types "cd app && npx tsc --noEmit"; run app "cd app && npm test"
    run export "cd app && npx expo export -p web"; } &
fi
{ run fmt "cargo fmt --all --check"; run clippy "cargo clippy -q --workspace --all-targets -- -D warnings"
  run test "cargo test --workspace"; run wasm "cargo check -q -p sim-core --target wasm32-unknown-unknown"
  run ios "cargo check -q -p sim-core --target aarch64-apple-ios"; run events "cargo run -q --release -p lab -- lint"; } &
wait
# After everything else: without a graphics chip the browser needs the whole machine.
if [ "$1" != core ] && [ ! -s "$log/failed" ]; then
  run browser "tools/dev/browser-tests.sh $how"
fi
[ ! -s "$log/failed" ]
