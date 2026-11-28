#!/usr/bin/env bash
# Compare the simplan output of the archived C++ core with the Rust core (AP-00b).
#
# Builds the C++ version from the branch archive/cpp-kern in a temporary git worktree,
# builds the Rust version from the current checkout, runs both with the same arguments and
# compares stdout, stderr and exit code byte by byte.
#
#   tools/compare_simplan.sh            # all cases, exit code 1 on any difference
#   CPP_REF=<commit> tools/compare_simplan.sh
#
# Needs: git, cmake, a C++20 compiler, cargo. The cases follow the trips of
# docs/KONZEPT.md 4.3 and 4.4 at real dates (fixed, so the output does not depend on "now"),
# plus the error paths of the CLI.
set -euo pipefail

ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
CPP_REF="${CPP_REF:-}"
if [[ -z "$CPP_REF" ]]; then
  if git -C "$ROOT" rev-parse -q --verify archive/cpp-kern >/dev/null; then
    CPP_REF=archive/cpp-kern
  else
    git -C "$ROOT" fetch -q origin archive/cpp-kern
    CPP_REF=origin/archive/cpp-kern
  fi
fi

WORK="$(mktemp -d)"
WORKTREE="$WORK/cpp-kern"
cleanup() {
  git -C "$ROOT" worktree remove --force "$WORKTREE" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

echo "C++:  $CPP_REF ($(git -C "$ROOT" rev-parse --short "$CPP_REF"))"
git -C "$ROOT" worktree add -q --detach "$WORKTREE" "$CPP_REF"
cmake -S "$WORKTREE" -B "$WORK/build" -DCMAKE_BUILD_TYPE=Release -DSIM_BUILD_TESTS=OFF >/dev/null
cmake --build "$WORK/build" --target simplan -j >/dev/null
CPP_BIN="$WORK/build/apps/simplan/simplan"

echo "Rust: $(git -C "$ROOT" rev-parse --short HEAD) (working tree)"
cargo build -q --release -p simplan --manifest-path "$ROOT/Cargo.toml"
RUST_BIN="$ROOT/target/release/simplan"

MARS_NEAR="--from earth --to mars --depart 2027-02-19T19:30Z"   # opposition 2027, ~101 Mio. km
MARS_FAR="--from earth --to mars --depart 2028-05-12T00:00Z"    # ~361 Mio. km
JUPITER="--from earth --to jupiter --depart 2027-02-11T00:00Z"  # ~652 Mio. km
SATURN="--from earth --to saturn --depart 2029-11-14T00:00Z"    # ~1.22 Mrd. km

CASES=(
  # Concept 4.4: Earth -> Mars (near), arrival in 3 days, travel triangle
  "$MARS_NEAR --arrive-in-h 72 --max-g 1"
  "$MARS_NEAR --arrive-in-h 72 --max-g 3"
  "$MARS_NEAR --arrive-in-h 72 --max-g 0.3"
  "$MARS_NEAR --arrive-in-h 72 --max-g 1 --ve 2500"
  # Concept 4.3: Mars in 20 h needs about 6 g
  "$MARS_NEAR --arrive-in-h 20 --max-g 3"
  "$MARS_NEAR --arrive-in-h 20 --max-g 7"
  # Concept 4.3: Mars (far), Jupiter (near), Saturn (near) at 1 g and 3 g
  "$MARS_FAR --arrive-in-h 110 --max-g 1"
  "$MARS_FAR --arrive-in-h 63 --max-g 3"
  "$JUPITER --arrive-in-h 142 --max-g 1"
  "$JUPITER --arrive-in-h 82 --max-g 3"
  "$SATURN --arrive-in-h 195 --max-g 1"
  "$SATURN --arrive 2029-11-18T22:00Z --max-g 3"
  # README examples and other paths
  "--from earth --to venus --depart 2026-10-01T00:00Z --arrive 2026-10-20T19:30Z --max-g 2"
  "--from mars --to earth --depart 2029-03-30T00:00Z --arrive-in-h 60 --max-g 1"
  "--from Earth --to MARS --depart 2027-02-19T19:30:12.5Z --arrive-in-h 72"
  "--from earth --to venus --depart 2016-12-31T23:59:59Z --arrive-in-h 48 --max-g 2"
  # Error paths
  "--from earth --to pluto --arrive-in-h 72"
  "--from mars --to mars --arrive-in-h 72"
  "--from earth --to mars --depart 2027-02-19T19:30Z"
  "--from earth --to mars --depart 2027-02-19T19:30Z --arrive 2027-02-18T00:00Z"
  "--from earth --to mars --depart 2051-06-01T00:00Z --arrive-in-h 72"
  "--from earth --to mars --depart gestern --arrive-in-h 72"
  "--from earth --to mars --depart"
  "--foo"
  "--help"
)

run() { # bin, args... -> "<stdout>\n--- stderr\n<stderr>\n--- exit <code>"
  local bin="$1" out err code
  shift
  out="$(mktemp)" err="$(mktemp)"
  set +e
  "$bin" "$@" >"$out" 2>"$err"
  code=$?
  set -e
  cat "$out"
  echo "--- stderr"
  cat "$err"
  echo "--- exit $code"
  rm -f "$out" "$err"
}

failed=0
for args in "${CASES[@]}"; do
  # shellcheck disable=SC2086  # word splitting of the argument list is intended
  if diff -u <(run "$CPP_BIN" $args) <(run "$RUST_BIN" $args) >"$WORK/diff"; then
    echo "  gleich     simplan $args"
  else
    echo "  ABWEICHUNG simplan $args"
    sed 's/^/    /' "$WORK/diff"
    failed=1
  fi
done

if [[ $failed -eq 0 ]]; then
  echo "Alle ${#CASES[@]} Fälle stimmen überein."
else
  echo "Abweichungen gefunden (- C++, + Rust)."
fi
exit $failed
