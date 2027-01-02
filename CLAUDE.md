# Phémios — Project instructions

## Priorities

- Local-first desktop client for Aède. Ordinary offline navigation performs no network requests.
- Ordinary browsing/playback never modifies source audio files or tags. The explicitly reviewed administrator file-tag editor is the sole exception and delegates its authority, protected backup and audio-preserving publication to Aède.
- Aède owns the music graph, identities, query semantics, accounts, playback and copy rules. Phémios presents these contracts; it does not create a second engine.
- Keep local facts, external attributed claims and derived results distinct. Unknown values are not false values.
- Unsupported capabilities and invalid input are explicit errors or unavailable controls, never silent fallbacks.
- Personal data and unreadable stores must not be destroyed implicitly. Cache data is disposable; credentials and annotations are not cache data.
- Every important behavior has a meaningful test; every bug fix begins with a failing test.

## Architecture

`src/` contains SolidJS views, pure presentation policies and centralized typed IPC. `core/` is framework-independent Rust for native client policies, with no Tauri dependency. `src-tauri/` owns native wiring and capability validation. Aède domain rules remain in Aède. Do not invoke arbitrary shell commands or expose broad filesystem/network capabilities.

Keep UI rendering pure and reactive. Use effects for external synchronization, not derived state. Keep modules focused, usually below 250 physical lines; explain coherent exceptions. Document exported contracts with JSDoc/Rustdoc, explaining constraints rather than restating types.

## Playback priority

- Keep one dedicated real-time output path per active playback device. The device callback consumes preallocated audio buffers directly. It never waits on the UI, catalogue, network, artwork, radio metadata, logs or background jobs. Socket, decoding and DSP producers feed it independently through bounded queues.
- Keep optional reads off the playback path. Shared resource reuse must not turn image, radio metadata or diagnostic work into a prerequisite for starting playback or supplying its next buffers. See [native playback continuity](docs/design/audio-continuity.md).

## Rust and TypeScript

Rust 1.90+ baseline, matching the declared requirement of the resolved Tauri dependencies; execution on that minimum toolchain remains pending. Follow `rustfmt.toml` and `clippy.toml`. Prefer minimum visibility, borrowed values and readable code. Library code must not use `unwrap` or `expect`. No unsafe code without explicit justification. TypeScript is strict, including unchecked-index and optional-property checks. Handle malformed data and storage failures visibly.

## Dependencies and network

The accepted stack is SolidJS, TypeScript, Vite and Tauri 2. Prettier, Oxlint and Vitest support the requested formatting, lint and behavioral verification. Explain and obtain agreement before introducing an additional product dependency. Keep npm and Cargo lockfiles, with matching Tauri Rust/API major and minor versions. Respect external service policy; opening a page must not fetch enrichment automatically.

## Verification

`tools/check.sh` is authoritative: formatting, lint, behavioral tests, TypeScript/build, bridge compatibility, Rust format/tests/Clippy/Rustdoc and native executable build. Run it before commits. `npm run build:native` additionally bundles the app. Distinguish browser checks, native host checks, other platforms and physical audio/copy acceptance.

Work is finished only when every new or changed interface name and text has an English translation: labels, buttons, messages, native errors, menus and accessible names. French source text goes through `t(...)`, with its English entry in `src/i18n/en.json`. Search the changes for untranslated text before reporting completion; the translation tests in `src/i18n/` must pass.

Hide a confirmed-empty optional section as a whole, including its heading, count and empty content container. Keep filters or pagination that can restore results outside the omitted section. Loading, failure explanations and useful creation/editing controls remain visible; unknown or failed data is not a confirmed empty result.

Visual changes also follow [UI acceptance](docs/coding/ui-acceptance.md#visual-change-completion): verify the real component and production styles in a browser, with a focused geometry/interaction regression for the reported defect. Source checks alone do not establish visual acceptance.

## Documentation and Git

Repository-facing documentation, comments and commits are English; the initial UI uses French for French system locales and English for other locales. Use fictional libraries and generic paths. Keep durable design in `docs/design/`, present status in `docs/coding/current-state.md`, and stable engineering rules here. Markdown has no maximum line length. Commit one coherent part at a time, with imperative English subjects of at most 72 characters. Create commits only when the user requests them; do not publish or push without authorization.

## Pull requests

Open a pull request as a draft and keep it a draft until the checks below are done. Before requesting review, its description must state:

- **Checks run:** each command with its result, and the platform it ran on. Name CI jobs that failed, were cancelled or are still pending.
- **Tried in the app:** the actions performed and what happened, with the operating system version and the exact Aède and Phémios revisions used together. If the tested build contains other branches or uncommitted changes, say so.
- **Test material:** what was really used, such as a physical disc in a drive, a decrypted folder on disk, an image or a generated fixture. A folder test is not a physical-disc test. For playback, say whether seeking and crossing chapter, clip and track boundaries were tried, and whether anyone listened to the output.
- **Not tested:** everything relevant that was not checked, including other platforms and hardware.

Claim only what was observed. When a maintainer reports a reproducible problem, add a failing test, fix it on the same branch and update the description before requesting another review.
