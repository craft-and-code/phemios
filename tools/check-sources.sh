#!/usr/bin/env bash
# Locked source verification only: no product App, frontend bundle or engine build.
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ $# -ne 0 ]]; then
    echo "Usage: tools/check-sources.sh" >&2
    exit 2
fi
python3 tools/check_sources_tests.py

npm run format:check
npm run lint
npm run check:vendor
npm test
npx --no-install tsc --noEmit
npx --no-install tsc --noEmit -p docs/components/tsconfig.json
npm run check:tauri
cargo fmt --all -- --check
cargo test --workspace --exclude phemios --locked --offline
cargo clippy --workspace --exclude phemios --all-targets --locked --offline -- -D warnings
RUSTDOCFLAGS="-D warnings" cargo doc --workspace --exclude phemios --no-deps --locked --offline
echo "All source checks passed. App compilation, packaging and installed-engine coherence were not checked."
