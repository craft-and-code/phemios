# UI acceptance and remaining checks

## Evidence boundaries

Browser previews and component stories use fictional catalogues. They establish layout and interaction behavior, not native IPC, physical sound, device compatibility or provider availability. Native macOS observations are distinct from software tests. Earlier individual-pass observations live in Git rather than a growing chronological log.

## Visual change completion

Use the existing component and production styles, including the actual host layout. Inspect inherited margins, control sizes and contextual overrides before adding offsets. A component with block margins can look misaligned inside a correctly centred flex row; fix the spacing at the appropriate ownership boundary.

Hide optional informational sections and fields when their data is absent. Keep explicit results and messages that explain an available action or a blocking error. Put technical evidence after the main content on detail pages.

When an action already shows progress inside its own button, refreshing confirmed content in the same view should leave that content in place without adding a second loader. Reserve the content loader for the first read.

Unavailable controls use a neutral disabled appearance even when their retained selection remains active. Restore the selected appearance when the control becomes available again.

For a reported regression, add a focused Storybook check of the observable contract: rendered centres/edges, containment, clickable bounds or state transitions. Reproduce the failure before the fix when feasible. Check the affected normal and narrow layouts, with relevant selected/unselected, hover/focus, disabled/pending and long-label states. Preserve the shared control conventions; do not widen the task into a redesign.

Visually inspect the accepted browser state and retain a screenshot. Passing types, lint or a static Storybook build is not execution of its interaction scenarios. Report browser, source and native acceptance separately, and respect any request not to rebuild Apps. The optional local `$phemios-ui-review` skill follows this repository contract; the rules remain available to other agents here without that skill.

## SQLite browsing regression checks

Use a connected fixture with more than 50 albums. Albums, Boxsets and Compilations in List, Grid and Cover Flow must expose the same complete filtered result without previous/next page controls. For a large catalogue, verify that a small Boxsets or Compilations selection still applies the index threshold to its own result count. Check the last edition, reverse order and a new filter; switching modes or refreshing the same catalogue must not strand covers or reset a confirmed selection. When switching layouts, retain the current entity at the reading edge, including when Cover Flow is still moving to its selected album. Cover Flow keeps a bounded artwork window and its alphabetical landmarks use the whole selection when loading is complete. When the index is visible, check that its current letter follows manual scrolling and updates after a jump, including at the end of the catalogue and in reverse order. The touch preview is independent of the current letter. Leave Albums after scrolling to a middle row and return while its first data batch is available. The loader must stay visible until the saved row is reachable. Jump by index in Artists, Albums, Boxsets, Compilations and Composers, then leave and return through the sidebar or Back. The selected row and active letter must agree on the first revealed frame. Repeat with Cover Flow while its saved cover is still loading.

In a paged view, select a letter absent from the current page by keyboard: the same button must keep focus through result replacement. For two sources with different offsets, the Previous control must move independently through each source's earlier windows. A temporary busy reply for the index must not permanently hide that source's letters. In an artist discography, retire a selected publication type only after the refreshed global counts confirm that it is no longer present.

SQLite browsing regression: use an edition whose title starts with `...` and enough normal titles to span several pages. The shared music picker and alphabetical album catalogues must keep punctuation ahead of the ordinary titles before paging. Confirm the # landmark and reverse order. Check the artist and album index thresholds independently (including `0`), a small compilation or boxset selection in a large library, and the separate Cover Flow controls. The histogram must keep its bars while a handle or a selection is dragged across a pending query; its source data must cover the full selection. When moving horizontally at either end of Cover Flow, the app must stay in the current collection. macOS verification should include a physical trackpad.

For Statistics and Moods, keep an already confirmed result visible during a refresh. When switching tags, keep the centred artwork placeholder without loading text; a failed identity read can still show its error. In Analysis, a visible album must request its artwork even if its album page has never been opened.

Open Coffrets and Compilations with both filter rails collapsed, then enable either rail with the existing control. Compare a confirmed empty histogram with an indexed source that cannot provide one: unavailable bars must not announce a zero count. An indexed Composer Cover Flow must reach the final result without a separate pager and preserve the composer key past the first batch. Jump past the first 50 albums, switch from Cover Flow and Grid to List, and check that the same reference is visible. Scroll back to the first album without another letter jump. In Composer List and Grid and in Labels, request an initial batch of 50 from each source. Prefetch the single remaining batch when up to 250 results fit in two batches. For large selections, request up to 200 additional rows per source when the tail is around one viewport away. Confirm that the first rows stay mounted and offscreen covers or logos are requested shortly before entering the viewport. Keep confirmed rows and totals during later reads. Exercise a failed batch, a filter or catalogue change, and the first and final batches on a catalogue larger than one window. Notes and Favourites expose lower-left cover edits on hover, focus, and touch, without triggering artwork navigation. The alarm queue picker shows the order and preserves repeated occurrences when saving the snapshot.

Open Artist, Album and Track directly before visiting any catalogue page. On an unchanged selection, remembering rows or publishing annotation updates must not trigger another read or remount the loader. Repeat with a delayed response and a scope change. Verify a known label logo both in the Labels grid and via its direct link: SQLite's summary does not contain label records. The ordered artwork queue and source-aware cache must supply these images without delaying playback.

In Tracks, use a library larger than one page. Verify that the rails count the complete result, including titles not yet displayed. Changing the year interval refreshes the initial counts; changing the initial interval refreshes the year counts. Text filters apply to both counts. Ordinary paging preserves the bars. In an Artist or Label biography, use a title and an artist absent from the resident browse pages. The links must resolve without visiting those pages first, and changing account or catalogue revision must retire the previous links.

Verify generated biography anchors and buttons retain their underline thickness and change only to the theme accent on pointer hover.

## Retained host observations

- Native account tests exercised source-specific connection/logout, isolated private annotations, pinned local HTTPS and public profile import. A browser preview does not imply a logged-in account.
- Artist portrait/cards/editorial rows, monochrome logos, full-height hit targets, sharp available banners and fallback backgrounds were checked on the development host. Editorial rows prefer backgrounds; cards remain portrait-first. Play retains its triangle rather than a loader.
- Cover Flow browser checks cover keyboard/drag/range navigation, resident positions, transitions and bounded rendered nodes. With an expanded catalogue header and a narrow or short viewport, the stage shrinks to keep every letter and the range above the playback footer. Fast-scroll artwork readiness remains a separate constraint; do not replace retention with an unverified eviction policy.
- Shared headers, pagination, empty states, contextual account notices and disconnected header removal were checked with real components. Disconnected History and personal workspaces reserve no empty header footprint. Tags/queue can admit either source; the Playback drawer remains independent.
- Native album checks exposed actual FLAC diagnostics. Integrity slots align OK/KO/neutral dash without shifting titles; KO disclosure remains inline. Stored analyses and transient decode verdicts remain distinct.
- Native radio directory results loaded without Aède, and isolated macOS playback reached its playing state at zero application volume. This is admission evidence, not acoustic or universal station compatibility. Provider outages were observed separately.
- Saved encyclopedia readers retain a TOC, contained return-to-top action and bottom page padding for long text; a tall fictional-article browser check demonstrated the layout requirement.
- Transfer destination/selection panes and converted filename previews were checked independently of physical-device acceptance. A detected iPod is not proof of a successful firmware-specific transfer.

## Manual regression checklist

1. Check a fresh/offline launch, source login/logout and account replacement while a private read, download or job is pending. Verify old data/feedback never reappears.
2. Exercise narrow/wide windows, long titles, empty/populated pages, fixed headers, bottom padding and shared arrow pagination. Verify fields/buttons, refresh loaders/cancellation, tooltips, focus and keyboard shortcuts.
3. Test queue append/repeated occurrences, clear/removal/reorder, drag ghost/placement, stopped replay, drawer retention and exact row lyric actions. Navigation must not cancel application-owned lyric batches.
4. Test album/track navigation, intrinsic-size cover enlargement, shared sizing/default reset, filters/collections and deliberate saved preferences. In Preferences, use Arrow Left, Arrow Right, Home and End to browse the tab strip without opening panels. Enter and Space activate the focused tab. Check that the focused tab remains visible in a narrow window without scrolling the page, and that direct links to unavailable Web tabs show a reachable Preferences panel.
5. Test actual output changes, DSP selection/preloads, seek/pause/Stop, volume restore, repeat/shuffle and screen inhibition through pause/stop. Use the [audio contract](../design/audio-continuity.md); a visual playing state is not listening acceptance. Moving the waveform cursor within the same occurrence keeps the cover, meters and current-listen cards mounted through buffering. The real clock, transport controls and history writes continue to follow the native state. Exercise the interaction in `Media/PlaybackCoverDetails/WaveformSeek`.
6. Test radio failover/live codecs, podcast pause/resume/download/listened evidence, permitted CD/CUE images and real portable-player transfer/ejection with disposable data.
7. Validate real provider keys/quotas, licences and safe biography links without publishing credentials; validate saved articles and backup/import under different accounts.

## Still requiring their own environments

Native Windows/Linux and minimum-toolchain execution, optical drive permissions, physical gapless/DAC output, HQPlayer and LAN renderer interoperability, network-mount changes, iPod/MTP firmware variants and sustained artwork working-set behavior need explicit acceptance. Signing/notarization and installing every generated platform package remain release tasks. No complete component coverage, platform certification or absence-of-bugs claim follows from the earlier UI checks.

## Procedures

Use [frontend documentation](frontend-documentation.md) for strict types, tests, Storybook and full-gate commands; [current state](current-state.md) records the latest qualified checkpoints. Keep new observations only when they change a durable limit, acceptance result or reproduction procedure.

Album format and quality badges follow the artist and year in their wrapping metadata row. Track format, quality and retained analysis badges occupy a dedicated row beneath the title, including long wrapped titles and narrow pages. Expanded folder content preserves the explorer's bounds and mounted inert navigation, with identical lateral content padding across formats; closing returns the same selected row, scroll offset and available focus target. Icon-only preview modes retain accessible names/tooltips and selected state.

Search fields share browser-completion/correction policy, including standalone filters. A double-click selects the entire query without submitting it, including the global search, Relations and the search inside a choice menu. Keep application-owned results and tag choices. Catalogue header actions must use catalogue sizing rather than compact row controls. Footer waveform acceptance compares both actual timestamp-to-waveform gaps and its unchanged bounds across unknown/known/remaining duration states. Static catalogue text is nonselectable across nested views/dialogs; inputs and rich-text editors remain selectable. Full-view raw text and Markdown must fill equal reader geometry under the actual global `pre` styles.

Native textareas resize vertically and keep at least one full line plus padding/borders visible; initial multi-line document sizes must not become a larger resize minimum. Credit correction disclosures share one header with a right-aligned refresh action, independent of stylesheet import order. Refresh does not toggle the disclosure; manual deletion remains explicit and provider exclusions reversible.

Collapsed correction disclosures must match neighbouring disclosure height. Hidden Refresh controls must leave no layout footprint; opened controls keep their normal hit area and vertical alignment. `Settings/LibraryTools/CompactCreditDisclosure` measures both states.

## Media/search follow-up, 2026-11-09

The actual component stories pass at 1280 and 390 CSS pixels: empty manual collection, advanced include/exclude selection, radio inspection/independent queue append, station detail and local share-card preparation. The empty selector footer originally exceeded its panel by 34 px; restricting the playback-only height limit corrects both widths. New stories use fictional entities, passive synthetic artwork and local logo bytes, without accounts or provider requests. Accepted PNGs are retained under the local test workspace `phemios-medias-2026-11-09`. These observations establish presentation behavior, not native/provider or physical audio acceptance.

## Form and radio feedback review, 2026-11-09

The advanced-selection story now includes the real enclosing form. Before correction, choosing two rows produced two unintended submissions; afterward it produces zero while Include/Exclude still change the rule. The radio-detail failure story first reproduces a missing alert, then verifies the retained station error. Both pass at 1280 and 390 CSS pixels. Accepted screenshots and the separate software DSP throughput fixture remain in the local test workspace. No physical output was opened and no App was rebuilt.

Review scenarios cover Media/ShareNowPlaying (PNG preparation and local browser-sharing callbacks), Media/PlaybackDsp (global reset/status), Media/PlaybackVisualControls/GlobalSettings (no saved-album dot), Data/PlayersContent/SelectedFolder (Remove → Reveal → Select geometry), Collections/EmptyEditor/Manual (equal-height picker/content columns) and Data/QueueSearch/RadioGutter (separate radio scrollbar clearance). These browser fixtures do not constitute installed-host or public social-post acceptance.

The DSP reset belongs to the top-right playback toolbar and shares its control centre. Default global settings alone do not light the DSP dot; modified global settings and a retained album correction do. In Playback, wheel input under the scene controls must leave the page and toolbar fixed. The DSP content panel provides its own scroll area. A manually granted transfer folder is immediately selected, so it has no redundant Select button. Radio composer rows reserve their own right gutter, including when embedded in a manual collection editor. Share-card branding aligns with the cover bottom at the lower right. Cloud hosting requires a separate explicit action; fixture success must not be reported as a live provider upload.

A detail opened from a Relations card must show its return link even when no artist or album page has been loaded from SQLite. Use it to return to the same card, including its reference and scroll position. The active alphabet entry changes text colour and keeps a transparent background. In the artist slideshow and album cover viewer, Escape closes the dialog and restores focus; on macOS using it in full screen must leave the native window in full screen.

In Notes, Favourites, Tags and the Collections manager, the visible result counter precedes the trailing actions with a 12 px gap when they share a row. Check a pending count, zero, a multi-digit total and an unavailable count without shifting the action group. Narrow hosts may stack the count above the actions with a visible gap and no horizontal overflow. Collections counts the complete filtered directory, not only its loaded cards. Direct label ratings and hearts appear in the respective personal view's All and Labels selections; clearing one removes that membership without changing the other annotation.

At the default 1280 × 860 logical content size, check Notes with the real sidebar and page insets: its French type/rating criteria, counter, sort, reverse, compact view and collection action share one row. The collection action follows the presentation control, matching Tags. At a narrow width the same controls may wrap, remain reachable and do not cause horizontal overflow.

## Reversing sort order

Scroll before clicking Reverse, then repeat with keyboard activation. Keep the same vertical pixel offset after local reordering and delayed result replacement, with focus on the initiating control. Cover the main viewport, a primary nested catalogue and explicitly scoped Track/queue/folder results; the shell must not scroll instead of its child. Repeat while a prior reversal is loading, and after deliberately interrupting restoration. Notes Labels keeps Create collection visible and enabled for a writable account, with the explicit album/track scope choice and rating bounds retained.
