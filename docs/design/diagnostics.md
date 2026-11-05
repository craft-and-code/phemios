# Local application diagnostics

The native application automatically starts a local journal when its OS application-log directory is writable. Preferences opens a dedicated **Diagnostic** tab, immediately before About in the tab list. It shows the latest 200 sanitized events, polls at most once per second while mounted and supports freezing the display, copying its plain text, exporting the retained journal as `phemios-diagnostic.json` through a native save dialog, and clearing the journal. Pausing or leaving this view does not stop native recording.

## Scope and privacy

One sanitizer constructs both live records and retained-file exports. Records include timestamps, current embedded versions and platform, fixed native-operation labels, Aède JSON request attempts and classified refusals, WebSocket admission/stream errors, local-engine lifecycle, numeric playback health, normalization mode, underruns and history-confirmation state. A failed audio worker records its outcome independently of frontend polling. Identical audio snapshots are coalesced for five seconds. Unknown codes/labels become `other`.

Rust panics retain only a compiler source basename and line; JavaScript faults retain only an allowlisted exception class and source basename/line/column. Exception messages, stacks, server free text, authorities, query strings, request bodies, credentials, account IDs, music references/titles, private paths, profile resource names and audio samples are excluded. The native journal belongs to the OS application profile, not an Aède account; its anonymous technical events persist across account changes. No automatic upload, analytics service or additional product dependency is introduced. The existing current-session 64-error frontend dialog remains separate and owner-scoped.

## Bounded ownership

The process-owned core service admits at most 256 pending event summaries through nonblocking sends to one background writer. No filesystem write, JSON serialization or diagnostic mutex is added to the real-time audio callback. Export, live reads, shutdown drain and clear share the writer queue. Dropped events and detected write failures are reported explicitly. Abrupt process/power loss may still lose queued events; this is troubleshooting evidence, not a complete audit ledger.

Three fixed JSONL files are retained, each at most 512 KiB, with a build header at each rotation. An empty OS-locked file protects rotation and clear against another instance. A second application instance continues running but reports that this journal is occupied instead of sharing an unsafe writer. The OS releases the lock when its owner exits. Existing symlinks, unexpected file types and oversized files are refused; no unrelated files are deleted.

The first live read seeds a bounded memory tail through the same retained-file parser; subsequent reads do not reread the files. Revisions preserve the rendered text/selection when nothing changes. Queued replies are retired on pause, clear and unmount. Truncated/malformed records are skipped during export/live initialization, counted and marked incomplete; their original files are preserved. Clear is explicit and affects only the three journal files, retaining the current build header and the lock.

## Verification and activation

Core tests cover privacy filtering, retained-record sanitization, restart, rotation, incomplete records, queue pressure, exclusive ownership, ordered export/clear and bounded live reads. A loopback HTTP integration reproduces `503 request_limit` while asserting the exported document excludes the fictional login, token, authority and selection. Frontend tests cover polling retirement, unchanged revisions, pause, retry, dialog cancellation, copy and late acknowledgements. Storybook uses production controls/styles for wide/narrow, live, busy and unavailable states.

The native adapters are type-checked and linted separately from the source-only gate. Installing these commands and their startup service requires a subsequent Phémios App build. Source/browser checks do not claim that a running older App has acquired them, that every server/media-provider internal message is captured, or that audio hardware has been qualified.

Native JSON bridge refusals emit a separate `request` event with fixed method/route/stage/code labels, including the catalogue publication probe. Arbitrary error strings, query values, bodies and credentials are excluded. This separates pre-HTTP admission failures from server HTTP errors.
