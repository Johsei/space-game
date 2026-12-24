#!/usr/bin/env bash
# Everything the CI checks, in parallel; about ten minutes, most of it in the browser. Prints only results and failures,
# ends with 1 if anything failed. `core` as argument: only the Rust part.
# After changes in core/ or bindings/ first run tools/dev/wasm.sh, or the app tests the old core.
cd "$(dirname "$0")/../.." || exit 1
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
  run flight "node tools/dev/flight.mjs undock run:3 drawn shot:undock 'hold:{\"throttle\":0.5}' run:3 'hold:{}' touch chip && node tools/dev/flight.mjs fight run:6 drawn shot:fight lose frames:12 drawn shot:lost && node tools/dev/flight.mjs --name lesson lesson && node tools/dev/flight.mjs --name gas --graphics high tap:ship-Heron undock run:20 'look:{\"yaw\":2.4,\"pitch\":0.1,\"zoom\":0.5}' gas && node tools/dev/flight.mjs --name slow --graphics auto undock slow"
  run bridge "node tools/dev/bridge.mjs kestrel,heron,albatross seat --size 390x700 && node tools/dev/flight.mjs --name bridge --graphics high --size 300x420 --setup '{\"view\":\"bridge\"}' tap:ship-Heron undock run:4 bridge"
  run map "node tools/dev/flight.mjs --name map undock run:12 drawn map && node tools/dev/flight.mjs --name marks undock run:9 drawn marks && node tools/dev/flight.mjs --name lever undock run:9 drawn lever"
  run room "node tools/dev/room.mjs --shots"
  run universe "node tools/dev/universe.mjs --shots"
fi
[ ! -s "$log/failed" ]
