# Album annotation imports

Settings > Imports accepts UTF-8 CSV/TSV album files. The workflow handles album favourites, integer personal stars, tags and notes only when the chosen file actually contains them. It does not read proprietary databases/backups, copy audio, edit embedded tags, import listening history or invent a migration of streaming-only entries. Artist/track annotations and playlist migration remain separate work.

## CSV/TSV contract

Spreadsheet files must first be saved as UTF-8 CSV/TSV; XLSX is not parsed. Identity headers can be suggested, while all private-field mappings start disabled. Personal stars must be distinguished from provider editorial ratings. A separate unchecked choice marks matched albums as favourites only when the user identifies the file as a selection of favourites.

## File admission and matching

The WebView's standard file chooser grants access to the single explicitly selected CSV/TSV. No filesystem plugin, arbitrary path IPC, provider credentials or new dependency is needed. File selection and parsing are limited to eight MiB, 5000 data rows, 32 columns and 16384 code units per cell. UTF-8 is decoded strictly. Comma, semicolon and tab separators, BOM, CRLF, doubled quotes and multiline notes are supported; duplicate/empty headers, control characters, unterminated quotes and ragged rows fail visibly. Formula-like text remains inert data.

The preview builds a bounded identity index from the selected source's retained catalogue. Normalized artist name and album title must match exactly; an explicitly mapped year further restricts editions. Ambiguous, missing, invalid and repeated destinations are never silently selected. The first hundred preview rows show source line, title, artist, desired private values and status; totals and confirmation apply to all admitted rows. Source selection chooses one destination account even when Local and Server share the visible catalogue.

Only 1–5 integer personal ratings are accepted; zero/empty ratings, false favourites and blank notes do not clear existing values. Tags have an explicitly chosen separator and are merged without removing the currently read values. Different existing ratings or nonempty notes skip the whole row. Current server tag/body limits are checked before mutation. Export names, imported values and previews are ephemeral, cleared on source/account change or view disposal, and are excluded from public caches and portable backups.

## Explicit writes and limits

Confirmation serializes existing authenticated annotation GET/PUT requests, carrying the captured native session generation and source. It reads each annotation again before deciding the patch. Auditor accounts cannot import. Wrong outer/nested targets, malformed confirmations and replies that do not confirm requested values fail; only confirmed saved fields update the current-owner projection. Tags are checked by membership rather than order. Logout/account replacement suppresses late results and remaining requests. Stop allows an already admitted write to be confirmed, then starts no further row. Failures never trigger an automatic retry, and confirmed prior rows remain stored. A new explicit preview is required to continue after completion or interruption.

This adapter reuses Aède's ordinary field-patch API rather than a transactional bulk endpoint. A separate client writing the same annotation between its final GET and PUT remains subject to that API's last-write semantics; the preview and refresh do not promise compare-and-swap isolation or an all-or-nothing import. Source audio and another account's records are outside the requested operations. Tests use fictional exports and injected private ports. Native acceptance uses only an isolated synthetic catalogue; importing a real-world export with all these optional columns remains separate acceptance work.

`SettingsImports` is a composition surface beyond the usual module-size guideline because the same ephemeral review/owner lifetime controls its file chooser, confirmation and progress. CSV parsing, matching/additive patch policy and serial writes live in separate independently tested modules; presentation mapping and preview also have standalone Storybook scenarios.
