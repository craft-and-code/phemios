# Shared library administration

Phémios exposes Aède’s existing maintenance without reproducing its domain rules. Administrator controls live in Preferences → Aède → Library administration, separately from the existing application-preference backup. Recording/work detail pages and Album expose a collapsed **Correct credits** editor; its add/exclude/restore operations preserve file tags and original source evidence. Album corrections apply to an exact edition; recording corrections apply to a performance and work corrections to the composition. Track pages retain their recording link rather than a second correction editor. The optional MusicBrainz identity accepts an artist UUID or artist-page URL; native input validation and the server's bounded error explain malformed input without an online lookup. An advertised `removable` manual credit offers confirmed permanent deletion; provider credits keep reversible exclusion/restoration. Without this additive flag, older engines retain their existing behavior. The pending confirmation is retired on source/account/reference changes and refuses a changed revision. The existing external-source review also includes stored AcoustID proposals, with the same accept/reject/undo actions and exact revisions. Fingerprint computation remains an explicit job.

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

## Finding the controls

In the French interface, open **Préférences → Aède → Administration de la bibliothèque**: **Regrouper des variantes de noms d’artiste**, **Sauvegarde complète d’Aède**, **Exporter le catalogue** (including attributed graph JSON) and **Sources manuelles et règles** share this disclosure. These are administrator actions on the selected engine. Stored identity proposals are reviewed in **Préférences → Sources externes → Correspondances MusicBrainz et AcoustID**, independently from the explicit fingerprint/lookup jobs. The Aède settings heading is **Administration Aède**, rather than a generation-only heading.

## Film chapters

A concert film is one long track. When a Matroska, MP4 or M4V file with AC-3 or E-AC-3 sound has at least two chapters, its album page shows **Film chapters** to an administrator, with one **Split into chapters** switch per film, off by default. A film without an album has the same switch on its track page. Pages without such a film show nothing.

The switch saves a choice in Aède and starts a scan, which applies it. The file is never modified. Ratings, notes and playlist entries belong to the tracks they were given to, so they are hidden, not moved, while the other form is shown. Phémios reads these facts again at each change and asks for confirmation when the present tracks have any, in either direction. Switching off brings the long track back with its own.

Chapters without a name of their own appear as numbered tracks and can be named in **Name the chapters**. The whole film stays in the album’s videos but does not follow its chapters in album playback. A chapter is not a separate file: it cannot be tagged or copied to a player on its own.

Both engine and native runtime must advertise `film_chapters_v1`. Aède decides which files qualify and where chapters begin and end.

## Integrity and selective forgetting

Diagnostic → File integrity explicitly creates missing references, checks every physical source or resumes interrupted engine work. Initial references are not healthy-file certificates. Optional exact source PCM equality and whole-file SHA-256 remain distinct from acoustic Chromaprint hints. Acoustic rows explicitly leave freshness unverified, without borrowing file-hash dates or SHA baseline labels in Diagnostic → Library duplicates. Playback exclusions do not hide files from these checks; offline roots are not reported as deletions. Task ownership/polling survives navigation, with account/source retirement and real progress. Pending integrity admission is bound to the captured login: replacement sessions can proceed without waiting for an old request, and an old completion cannot release the new session’s duplicate-submit guard.

The engine owns hashing, checkpoints, grouping and the portable version-5 reference backup. The interface offers no replacement of a mismatched baseline and never deletes music. Native and server `library_integrity_v1` capabilities are both required; source checks do not update installed clients/engines.

Settings → Aède → Library administration includes selective forgetting of retained source assertions/decisions or imported analyses, optionally pending-only. A paged exact preview and its filter-bound revision precede explicit confirmation. Changed data invalidates consent. Original reports, music, private annotations and integrity references are preserved. Source changes require a scan; an explicit enrichment can retrieve them again. Native/server `library_maintenance_v1` is required.

## Backup coverage

Preferences → Backup offers a personal Aède snapshot and the existing portable interface/podcast/article export for the selected authenticated account. Keep both when moving that account. The Aède snapshot includes the canonical personal store (favourites, notes, ratings, histories, playlists, collections, preferred editions, exclusions, account preferences and physical items) and exact managed photos. It contains no catalogue, other owners, credentials, parental rules, shared source assertions or shared filing/relocation data. The new account route does not hydrate a cold SQLite catalogue.

Personal restoration requires an immutable native preview and explicit confirmation, replaces only the selected current account, validates combined quotas and immutable photos, and preserves every other account and parental usage. A changed login/source retires its ticket and delayed results. Credentials and session identity never come from an archive. Preferences are reloaded after restoration. The portable preference export keeps its established additive native podcast/article restore.

Phémios no longer offers or admits full installation archives. Named account sessions, even administrators, cannot export/import that format through Aède. The trusted OS installation operator retains CLI/global maintenance, without redefining the legacy archive format. Audio/video, shared artwork/lyrics, downloaded media, installation secrets and device configuration need their own handling. Personal JSON archives are not encrypted and must be kept private. Provider credentials use [native credential storage](credential-storage.md).
