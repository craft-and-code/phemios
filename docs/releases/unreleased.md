# Phémios — Next release draft

- Keep alphabet navigation in A–Z order when catalogue sorting is reversed; add an independent artist-index threshold and support the poster scroller. Show moon/cloud weather at night and strengthen the bounded audio-reactive cover motion.
- Group identified Live editions in artist Concerts. Automatically scan after configured local-folder edits, once per batch, without re-running enrichment.

- Keep cover/details and meters contained after leaving fullscreen, follow the pointer immediately, and expose linked edition years/labels. Align alphabet jumps below the sticky header and place listening-time spacing after yesterday.
- Show exact credited track links in expandable participation-card footers, using Aède’s shared filter without a second credit catalogue.

This reviewed change list is the preparation source for the next version-specific release notes. No version number, publication date or release authorization is implied. Before tagging, copy these changes into `vVERSION.md`, add the exact platform download/checksum links, and clear this draft only after carrying the entries forward. The release workflow appends the complete Git commit history automatically.

## Added

- Share the album alphabet rail across Albums, Boxsets, Compilations and Composers, retaining the complete-library threshold and composer-name landmarks.
- Add a subtle measured-audio zoom to the large Playback artwork, with stronger bounded pointer motion and pause/reduced-motion handling.
- Add private per-edition EQ/preamp profiles using the shared Aède editor and preset library, composed with the listening profile in DSP playback.
- Replace album track omission icons with leading inclusion checkboxes; explicit row Play remains available.

## Fixed

- Register native playback with macOS media controls and route system commands to the active transport. With macOS Accessibility permission, resume a prepared queue using the keyboard Play key before the first playback in the foreground.
- Load linked artwork in global search results through the shared catalogue image cache.

- Shorten PCM seek buffering through the shared Aède transport and retire obsolete voices without blocking the current seek on pending history replies. Preserve the resume ramp, full starvation reserve and late history failures.
- Retain restored waveform/cursor visibility before Play and relax cumulative-listening widget spacing without normal-width overflow.
- Align the footer track number, measured audio bars and title on one vertical center; remove the separator dot while retaining title truncation.
- Join the first About card to the settings tabs with square top corners.
- Replace the queue's speaker/pause glyph with the shared four-bar measured-output indicator, centered over the complete title/artist row, inset from the right edge and flat while paused.
- Breathe the Playback-view icon slowly between white and gray only while music is playing on another view; keep its steady green accent on the Playback view and respect reduced-motion preferences.

## Changed

No pending changes.

## Browser capabilities and waveform anticipation

- Add browser radio discovery/playback, RSS/Apple podcast acquisition subject to provider CORS, private subscriptions/listening marks and Wikipedia saved copies, JSON analysis import and catalogue statistics derived from real demo recordings.
- Reuse Aède HTTP domain/account/generation views in the personal same-origin profile; retain hardware, protected-provider and supervised-playback limits.
- Add browser JSON/CSV/text exports, private-data backups and original-file copying into a user-chosen folder where File System Access is supported. No native conversion, MTP/iPod or ejection support is implied.
- Remove transition waveform spinners and prepare the next queue occurrence through an owner/catalogue-scoped, bounded envelope cache, without decoding the entire queue.

## Native PCM processing and development

- Preserve native PCM conversion and tone history across compatible library tracks, expose the existing normalization/tone/preamp settings, and use the shared TPDF quantizer for precision-reducing integer output. Keep DoP and explicit overlaps separate.
- Prepare `npm run tauri dev` from the exact workspace audio revision and its matching embedded engine, including unpublished locally available commits, without rewriting the pins to a published release.

- Add optional native music preventive gain from current FlacCompagnon peaks, linked true-peak protection, bounded local WAV FIR convolution and headphone crossfeed through the shared DSP. Preserve natural histories and final tail attribution; require explicit source-clock float-headroom admission. Advanced changes apply on output reopening. App/embedded-engine builds, publication and physical output acceptance remain separate.

- Add reversible per-account album track omissions, with leading inclusion checkboxes and dimmed rows. Aède resolves implicit album playback and playlist additions; direct track Play and existing playlists remain available.
