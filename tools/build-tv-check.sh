#!/usr/bin/env bash
# Build a standalone synthetic-only companion; never replace the installed Phémios app.
set -euo pipefail
cd "$(dirname "$0")/.."
test "$(uname -s)" = Darwin || { echo "TV Check requires macOS." >&2; exit 1; }
bundle="${1:-/tmp/Phemios TV Check.app}"
case "$bundle" in /*.app) ;; *) echo "Expected an absolute .app destination." >&2; exit 2 ;; esac
if test -f "$bundle/Contents/MacOS/phemios-tv-check" && lsof -t "$bundle/Contents/MacOS/phemios-tv-check" >/dev/null 2>&1; then
  echo "Quit TV Check before updating its bundle." >&2; exit 1
fi
cargo build -p phemios-tv-check --locked --offline
mkdir -p "$bundle/Contents/MacOS"
target="${CARGO_TARGET_DIR:-target}"
cp "$target/debug/phemios-tv-check" "$bundle/Contents/MacOS/phemios-tv-check.next"
mv "$bundle/Contents/MacOS/phemios-tv-check.next" "$bundle/Contents/MacOS/phemios-tv-check"
python3 - "$bundle" <<'PY'
import plistlib,sys
from pathlib import Path
bundle=Path(sys.argv[1])
info={
 'CFBundleIdentifier':'fr.craftandcode.phemios.tvcheck',
 'CFBundleName':'Phemios TV Check','CFBundleDisplayName':'Phemios TV Check',
 'CFBundleExecutable':'phemios-tv-check','CFBundlePackageType':'APPL',
 'CFBundleVersion':'1','CFBundleShortVersionString':'0.1.0',
 'LSMinimumSystemVersion':'14.2','NSHighResolutionCapable':True,
 'NSAppTransportSecurity':{'NSAllowsLocalNetworking':True},
 'NSScreenCaptureUsageDescription':'Share only this tool’s generated test pattern with the television you select.',
 'NSAudioCaptureUsageDescription':'Send only this tool’s synthetic test tone to the AirPlay receiver you select.',
 'NSLocalNetworkUsageDescription':'Serve the generated test picture and tone to the AirPlay receiver you select.'}
with (bundle/'Contents/Info.plist').open('wb') as stream: plistlib.dump(info,stream)
PY
# A real local signing identity preserves the designated requirement across builds.
# Ad-hoc signing remains usable for a single build but may require a new permission.
codesign --force --sign "${PHEMIOS_TV_CHECK_SIGN_IDENTITY:--}" --identifier fr.craftandcode.phemios.tvcheck "$bundle"
codesign --verify --strict "$bundle"
printf '%s\n' "$bundle"
