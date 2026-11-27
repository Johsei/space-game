#!/bin/bash
# Setup script for the Claude Code cloud environment "spacegame".
# This is a copy: the live version is pasted into the environment dialog at
# claude.ai/code (field "Setup script"). Change both together.
#
# Runs as root on Ubuntu 24.04 before Claude Code starts. The result is cached
# as a filesystem snapshot if the script finishes in about 5 minutes, and is
# rebuilt when the script or the allowed domains change, or after ~7 days.
# The script must exit 0, otherwise the session does not start.
set -uo pipefail

# Failures are reported but do not block the session start. The first session
# checks the result (rustup target list --installed).
try() { "$@" || echo "SETUP WARNING: failed: $*" >&2; }

# Rust: current stable toolchain plus targets for AP-00b (core), AP-06 (WASM)
# and a compile check for iOS. Linking for iOS needs Xcode and happens on EAS
# or a Mac, not here. Needs static.rust-lang.org (in the default allowlist).
if ! command -v rustup >/dev/null 2>&1; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs -o /tmp/rustup-init.sh \
    && try sh /tmp/rustup-init.sh -y --profile minimal
  # shellcheck disable=SC1091
  [ -f "$HOME/.cargo/env" ] && . "$HOME/.cargo/env"
fi
try rustup toolchain install stable --profile minimal -c clippy,rustfmt
try rustup default stable
try rustup target add wasm32-unknown-unknown aarch64-apple-ios aarch64-apple-ios-sim

# Python tools: fetch_horizons.py needs only the standard library,
# build_ephemeris.py needs numpy and (for AP-03) spiceypy.
try pip install --root-user-action=ignore --break-system-packages numpy spiceypy

exit 0
