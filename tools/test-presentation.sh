#!/usr/bin/env bash
# Native encoding only: no application installation, screen capture or receiver connection.
set -euo pipefail
cd "$(dirname "$0")/.."
test "$(uname -s)" = Darwin || { echo "Presentation encoding requires macOS."; exit 1; }
output=$(mktemp -d "${TMPDIR:-/tmp}/phemios-presentation-test.XXXXXX")
trap 'rm -rf "$output"' EXIT
xcrun clang -fobjc-arc -Wall -Wextra -Werror src-tauri/src/presentation_native_tests.m \
  -framework CoreAudio -framework AppKit -framework ScreenCaptureKit -framework AVFoundation -framework AVKit \
  -framework UniformTypeIdentifiers -framework CoreMedia -framework CoreVideo -framework CoreImage -framework CoreGraphics -framework WebKit -framework AudioToolbox \
  -o "$output/encoding-test"
xcrun clang -fobjc-arc -Wall -Wextra -Werror src-tauri/src/presentation_player_tests.m \
  -framework AVFoundation -framework Foundation -framework CoreMedia -framework CoreVideo \
  -o "$output/player-test"
for mode in cast airplay audio; do
  "$output/encoding-test" "$mode"
  python3 tools/presentation-player-test.py "$output/player-test" "$mode"
done
