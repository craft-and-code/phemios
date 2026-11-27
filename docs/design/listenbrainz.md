# ListenBrainz

## User flow

Settings → External sources offers ListenBrainz for the currently selected Local or Server Aède account. Open the linked [ListenBrainz token settings](https://listenbrainz.org/settings/), save a personal token, then explicitly enable automatic submission. Saving a token validates it but does not activate sharing. The interface states that submitted listens are public. Existing visits, including an ongoing visit at activation, are excluded; there is no retrospective history import.

The shared secret field keeps the usual Save/Delete lifecycle, disabled and pending states. Opt-in stays at its last confirmed value after a refused update. A visible status gives the provider username, acknowledged submissions and pending count. Synchronize attempts one bounded pass; errors remain visible without interrupting playback. Pausing submission keeps pending listens; deleting the token also clears its derived queue/receipts without changing Aède history. Credentials are independent for each immutable owner and Aède authority; managed Local ports do not create new owners.

## Confirmed listens

The first version supports catalogue tracks played by the native Aède transport. A library-owned coordinator survives navigation and observes confirmed playback checkpoints, including Stop and outgoing-track transitions. While native playback is active, it checks every 30 seconds. A pending queue retries when its persisted backoff permits; an idle account without pending listens makes no history or provider requests. Replaced logins retire pending replies and dispose their timers. Unsupported native hosts show an update requirement through `listenbrainz_v1`.

Qualification uses acknowledged `ms_played`, never cursor position: at least half the known track duration (rounded up), capped at four minutes, or four minutes when duration is unknown. The account-private history endpoint supplies track visits and safe artist/title/album projections; an exact track read supplies duration and available recording MBID. Artist MBIDs are retained when the history projection supplies them. Audio bytes, paths, Aède credentials, personal notes and ratings are never submitted.

Radio metadata, podcasts, CD/streaming routes, live `playing_now` announcements, full-history import and recommendation browsing are outside this version. ListenBrainz itself provides statistics and recommendations from submitted listens; they are not new Phémios views.

## Native storage and delivery

`core/src/listenbrainz` owns the typed configuration, collection rules, bounded provider and delivery logic. The Tauri command captures one exact source/client/login before blocking work; neither filesystem paths nor provider authorities come from the WebView. The token and durable outbox use the existing atomic owner-private document store (`listenbrainz`, 8 MiB, protected file permissions). Only non-secret status reaches the frontend. These credentials and delivery records are excluded from personal preference backups.

Before collection and disclosure, live Aède account/parental admission is rechecked through the existing client guard. An active artist/album/track filter suspends export and retains the queue. Auditors cannot change configuration. Consent grants also use the live private-write boundary; local opt-out and receipts remain exact-session-bound without requiring an additional network round trip. Playback threads never acquire the optional provider worker lock.

New qualified payloads are durably published before any submission. A successful provider response retires only that batch and persists its receipts; failures keep the same payloads for retry. SHA-256 keys of canonical track/start-time evidence avoid ordinary duplicates. This is retry-safe local delivery, not a distributed exactly-once guarantee after an uncertain remote acknowledgement or a local receipt-write failure.

Limits: 200 recent native history entries per pass, 16 metadata lookups per pass, 512 outgoing listens, 1,024 recent receipts, 256 unchanged insufficient-listen observations and 100 submissions per batch. Missed visits outside the retained history window cannot be reconstructed. A full outbox reports an error and retains already collected listens; activation does not backfill old visits.

The provider is fixed to `https://api.listenbrainz.org`, with no redirects, an eight-second timeout, a bounded token-validation response, a named User-Agent and the documented `Token` authorization scheme. Requests are spaced by at least one second and respect provider rate-limit reset headers. Retriable failures persist their next attempt time; authentication refusals request token replacement. Error text excludes tokens and raw provider bodies. See the [official API](https://listenbrainz.readthedocs.io/en/latest/users/api/core.html) and [rate limits](https://listenbrainz.readthedocs.io/en/latest/users/api/index.html).

## Verification

Native fixtures use temporary files, fictional owners and local HTTP servers, never a real ListenBrainz account. They cover threshold/seek behavior, opt-in and previous-visit exclusion, owner isolation, restart/retry, persistence failure before disclosure, token removal, malformed storage, role replacement and parental-policy suspension. Frontend tests cover capability failure, replaced-login replies, Stop checkpoints, coalescing and idle/backoff behavior. Settings integration tests retain their existing key lifecycle coverage.

`Settings/ListenBrainz` Storybook scenarios use the real props-only view and shared controls. They exercise token Save/Delete, opt-in/off, refused updates, pending retries, read-only/old-host/busy states, keyboard interaction and production-style containment at 1280 and 390 px. Provider authentication and public submission with a real user token remain separate acceptance; no real account is connected by source verification.
