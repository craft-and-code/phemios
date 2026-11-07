# Shared library administration

Phémios exposes Aède’s existing maintenance without reproducing its domain rules. Administrator controls live in Preferences → Aède → Library administration, separately from the existing application-preference backup. Recording/work detail pages and Album expose a collapsed **Correct credits** editor; its add/exclude/restore operations preserve file tags and original source evidence. The existing external-source review also includes stored AcoustID proposals, with the same accept/reject/undo actions and exact revisions. Fingerprint computation remains an explicit job.

Library administration groups full engine backup/restore, catalogue and attributed graph JSON, raw album/track CSV, source JSON/template import/export, portable rules and shared artist spelling filing. Filing changes take effect at the next explicit scan. Shared logic lives in Aède core and is reused by its CLI and HTTP routes; Phémios owns presentation and native dialogs only. No DSP editor is added by this delivery.

Both engine and native runtime must advertise `library_tools_v1`. An older running App displays an update hint; a UI reload cannot activate new native commands. This delivery is source-only: Apps and the installed embedded engine are not rebuilt or replaced.

## Documents and consent

Native commands choose/save files and retain immutable imported text; complete archives, private account verifiers and file paths never enter the WebView. The generic request bridge explicitly refuses the document endpoint. Native export proposes fixed filenames and uses private temporary publication; active Aède store filenames, symlinks and special destinations are refused. A credential archive is an ordinary private file on Unix. Maximum original document size is 64 MiB.

A preview contains only allowlisted status/count fields and an opaque native ticket. Applying consumes its exact source/login/document consent once, with a 15-minute limit and server-side affected-data revision checks. Cancellation retires only that preview; changing accounts cannot authorize it for the replacement principal. No mutation is retried automatically. Restoring credentials revokes sessions; the managed local administrator access verifier is preserved so the local engine can reconnect after disable/restart. Other supplied accounts are restored.

Restoration requires stopped playback and no running engine job/scan. Absent/unreadable archive parts preserve current stores. Files publish individually atomically, not as a multi-file transaction; interruption can require completing restoration. Imported personal rules belong to the receiving account, while artist filing is installation-wide. Attributed graph export includes only that owner’s private data. These are administrator installation operations, not access to another account’s private UI.

## Verification

Server loopback tests exercise admin refusal, reversible credit edits, stale revisions, source preview consent, unrelated personal writes and playback-blocked restoration/session revocation. Core document transport tests verify immutable native-only bytes, source/login isolation, one-shot consent, cancellation and expiry. Frontend parsers reject mismatched scopes/pages and malformed responses. `Settings/LibraryTools` and the AcoustID source-review story use real controls and production styles with fictional in-memory callbacks. They perform no file, account or provider operation; native file dialogs require separate running-App acceptance after a future authorized build.

The 2026-11-07 source gate passes 2,438 frontend, 118 tooling and 669 Rust cases. Production native `cargo check` and warnings-denied Clippy also pass without linking or packaging the App. Browser checks at 430 and 1280 pixels verify containment, matching action heights, export selector/button alignment, preview cancellation and reversible credit actions; the AcoustID fixture retains accept/undo. These are presentation and source checks, not live provider or native-file-dialog acceptance.

Review acknowledgements must retain the selected claim ID, source, reference, proposed identity and requested decision. A syntactically valid response for another claim is not a successful confirmation. The client refuses it before changing the selected card.
