#!/usr/bin/env bash
# The app in a real browser, without a graphics chip. Needs a fresh `npx expo export -p web` in app/ and tools/dev/wasm.sh.
#
#   tools/dev/browser-tests.sh quick alone      before every merge: can one fly, shoot, dock?
#   tools/dev/browser-tests.sh quick together   and two people in one universe?
#   tools/dev/browser-tests.sh full [alone|together|speed]   everything, every night (.github/workflows/night.yml), 20 minutes
#
# What belongs where (E-054): quick is what makes the game useless when it breaks, and stays under two
# minutes each. Everything else goes to full. Name of a step as third argument: only that one.
cd "$(dirname "$0")/../.." || exit 1
how=${1:-quick} part=$2 only=$3 failed=0
step() { # part, name, command
  [ -n "$part" ] && [ "$part" != "$1" ] && return
  [ -n "$only" ] && [ "$only" != "$2" ] && return
  echo "== $2"; local from=$SECONDS
  bash -c "$3" && echo "== $2 ok, $((SECONDS - from)) s" || { echo "== $2 FAILED"; failed=1; }
}
flight="node tools/dev/flight.mjs --name"
step alone lesson "$flight lesson lesson"
step alone touch "$flight touch undock run:3 'hold:{\"throttle\":0.5}' run:3 'hold:{}' touch"
if [ "$how" = quick ]; then
  step together boarding "node tools/dev/boarding.mjs --shots"
  step together universe "node tools/dev/universe.mjs --quick"
else
  step alone fight "$flight fight fight run:6 drawn shot:fight lose frames:12 drawn shot:lost"
  step alone sneak "$flight sneak sneak 'hold:{\"throttle\":0.1}' run:30 'hold:{}' wait:500 shot:dark"
  step alone chip "$flight chip undock run:3 chip"
  step alone gas "$flight gas --graphics high tap:ship-Heron undock run:20 'look:{\"yaw\":2.4,\"pitch\":0.1,\"zoom\":0.5}' gas"
  step alone slow "$flight slow --graphics auto undock slow"
  step alone map "$flight map undock run:12 drawn map"
  step alone marks "$flight marks undock run:9 drawn marks"
  step alone lever "$flight lever undock run:9 drawn lever"
  step alone bridges "node tools/dev/bridge.mjs kestrel,heron,albatross seat --size 390x700"
  step alone bridge "$flight bridge --graphics high --size 300x420 --setup '{\"view\":\"bridge\"}' tap:ship-Heron undock run:4 bridge"
  step speed perf "node tools/dev/perf.mjs --check"
  step speed leaks "node tools/dev/leaks.mjs --check"
  step speed hitch "node tools/dev/hitch.mjs --check"
  step speed webgl "WEBGL=1 node tools/dev/hitch.mjs --ways lost-Heron,fight,bridge --check"
  step speed bench "node tools/dev/bench.mjs port,hall --size 300x500"
  step together room "node tools/dev/room.mjs --shots"
  step together boarding "node tools/dev/boarding.mjs --shots"
  step together universe "node tools/dev/universe.mjs --shots"
  step together trade "node tools/dev/trade.mjs"
fi
exit $failed
