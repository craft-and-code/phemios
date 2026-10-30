# Album PDF booklets

`AlbumBooklets` is the props-only presentation boundary: one accessible book icon per document, a busy state and visible/retryable failures. `AlbumBookletActions` owns the live album/account read and explicit click; no document request is made by the Storybook presentation itself. Browser-only use does not claim a native system-viewer action.

The selected Aède source must advertise `album_booklets`. `GET /api/v1/booklets?ref=release:…` returns bounded document IDs, names and sizes. The engine recognizes adjacent regular PDF filenames containing `Digital Booklet`, ignoring case and accepting spaces/underscores/hyphens; it checks the release/track folders, watched roots and exclusions. No client filesystem path is requested or exposed. An older engine yields no action.

Clicking invokes `aede_open_booklet` with the source-qualified release reference, an opaque document ID and the original native session ticket. The command uses the existing source resolution and session admission, downloads fresh authenticated PDF bytes, refuses redirects through the existing transport, bounds input to 64 MiB and checks the PDF signature. It rechecks the original session before publishing/opening. Clearing the disposable cache during a download also retires the operation.

The cache copy is keyed by server/account/reference/document/content and lives below the application-owned source cache, so clearing that cache removes it. The original album PDF is never changed. Fixed OS helpers receive the absolute cache path as a separate argument; the existing HTTP(S) browser opener remains URL-only and no generic path-opening IPC is added. A successful return means OS handoff, not a guarantee that an external reader has rendered the pages.

No dependency or database migration is required. Source-level tests cover listing validation, owner/source admission, retired reads, malformed identities/PDFs, cache isolation/clear retirement and busy-retry retirement. Native executable compilation can check wiring separately from installed-App/embedded-engine acceptance; macOS/Windows/Linux viewer associations remain OS-level acceptance.
