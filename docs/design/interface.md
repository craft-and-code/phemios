# Interface contract

## Identity and navigation

Home is reachable through the wordmark and the account avatar after Settings. Its modular owner-private dashboard shares account preferences and Aède's statistics projection; default rows, per-widget eyes, drag grips, photo and explicit weather location are defined in [Home dashboard](home-dashboard.md).

Reuse Aède's dark surfaces, typography and accent palette. The dot in `phémios.` and primary buttons use the same accent token. Artist/album artwork is never removed by a compact display mode. Navigation can be hidden; the current cover and transport stay independent of list scrolling.

Start from artists, albums, compilations when present, countries when known, and genres. Keep favourites, smart collections, listening history, static M3U lists, relationship discovery and external-player export reachable. Artist pages distinguish owned discography, source-known missing releases, guest/compilation appearances, writing/production contributions, biography with attribution, dated membership and already-fetched images. Album details open as a full page with rating, favourites, tags, personal notes, tracks, credits, source disagreements and attributed analyses.

Personal stars and favourites are edited in detail annotation panels, without cover overlays. The track detail’s green single-track Play remains beneath the title metadata; the independent cover action plays the album from the current track.

Album-cover Play scales moderately with artwork: 30–48 px in album cards and 32–64 px in Cover Flow. Paired compact-list controls and detail/footer transport retain their existing dimensions.

## Icon presentation

All interface control/navigation glyphs use the official Lucide Solid components through the shared semantic `Icon` adapter: 18 px, 1.6 stroke width and inherited color. Labels, roles and pressed/disabled state remain on the surrounding controls; glyphs are decorative. Existing semantic names remain stable for saved menus and dynamically described devices, with List as the neutral fallback for unknown names. Synchronized lyrics and opposite transport states retain distinct glyphs. Only the selected components ship locally; no network request loads icons. Data-driven diagrams, waveforms, maps and product wordmarks retain their own rendering.

## Sliding filters

The user may show years, alphabet or both. Each rail has two bounds. Drag a bound to resize the interval; drag the selected band to move it while preserving its span. Keyboard arrows move the band; Home/End move it to domain edges. Display the chosen bounds throughout. The selected band has a larger pointer hit area and captures its stationary track; document-level tracking keeps diagonal or fast movement active after leaving the band or losing capture. It preserves the initial span, applies the final release position and skips unchanged rounded bounds. Release, pointer cancellation, Escape, window blur, domain/value replacement and disposal end tracking and remove its listeners. Native bounds and keyboard actions remain independent. Include separate treatment for unknown years and nonletter initials.

Year bounds are inclusive and come from the available catalog. Alphabet initials fold accents/case and map nonletters to `#`; alphabet filtering targets the names of the current list (artist names or album titles). Year filters on artists retain artists with a matching local release. Combined filters intersect. Changing the view preserves the chosen filter configuration and visibly identifies its context.

## Countries and relations

Countries use a rotatable, zoomable globe with actual geographic boundaries bundled locally, country picking and a keyboard-accessible country list. Unknown origin remains explicit. Country counts follow sourced artist origins, never pressing countries. The renderer and public-domain asset are documented in `geography.md`.

Relationship discovery uses the existing graph: performers, collaborators, credited roles and dated membership. A collaboration does not become band membership. Edges retain roles, periods and provenance. Provide keyboard/list navigation alongside the graph and bound visible graph work.

## Media and playback

Use banners at the top of the artist page and a legible, subdued background only when already fetched. Portraits, logos, album covers, booklets and cdART retain their identity and attribution. No automatic external enrichment. Cache artwork on disk per server/account/version, with a bounded decoded-memory working set, pinned visible images and directional prefetch. Never persist account secrets in browser preferences.

Lyrics follow consumed playback time; simulations and physical-output evidence stay distinct. Moving visualizations observe the consumed signal, respect reduced motion and do not block audio or catalog rendering. Native strict bit-perfect is route-specific; processed remote PCM is not proof of original output. Volume/output controls reflect the capabilities of the selected route.

## External players and export

Separate audio-output devices from mounted storage destinations. The export page selects an existing attached player/card/drive, selection or collection, sidecars, verification of newly written and existing files, optional supported conversion and destination playlists. Preview before transfer. A disconnected destination must never become a new local folder. Preserve Aède's path/overlap, source-integrity, atomic-publication and explicit replacement rules. Lossy conversion is not byte equality with the source. Do not duplicate these rules in a browser-only copier.

## Integration boundaries

Native artwork/prose, paged tag search/current-owner annotations, private M3U publication and scoped analysis tasks are defined in `native-integration.md`. Collection evaluation, richer dated credits/relations, persistent device profiles, repeat/shuffle/lyrics/effects and mounted-player copy still require their own frontend/native orchestration. Never infer HTTP endpoints from CLI availability. Downloaded M3U paths/URLs must match the intended local/remote client and authorization context.

## Browsing controls

Years are the sole default rail. Each visibility icon toggles independently, including neither; hidden intervals never keep filtering. Date-unknown inclusion is shown only when undated releases exist and the year rail is active. Country selection is a union, intersected with other facets: ordinary activation replaces it, Command on macOS or Control on Windows/Linux toggles individual countries. Globe and keyboard-accessible country buttons share this policy.

The main artist/country/genre catalog lists only artists referenced by Aède's canonical album-artist field, matching singular Submariner browsing. Supporting credits remain in the full catalog for search, participations, favourites and relation exploration; a supporting musician with their own release is also a principal artist. Names and external person/group classifications never decide inclusion.

Connection popovers close via outside pointer activation or Escape, keep focus within while open and restore trigger focus on dismissal. Field focus uses the whole input edge rather than an offset partial outline.

### Visual personal notes

Artist and album pages use the same current-owner annotation component. Stars and the favourite heart have 18 px glyphs, unframed controls (28 px high), labels and pressed states. Star glyph edges overlap slightly through a 14 px horizontal step; neighbouring hit areas do not overlap, so the fourth star cannot activate the fifth. Clicking the selected rating again clears all stars; clicking another selects that rating. CommonMark notes use the explicitly approved Milkdown kit with bold, italic, heading, paragraph, lists, quote and undo/redo icons. Stored Markdown is hidden during normal editing. Account/server annotations remain authoritative. Stars and heart save on activation, with ordered single-field writes and visible failure/rollback. Notes and tags alone use the explicit save button; icon responses preserve their draft. Untouched note source is not normalized by merely opening the editor.

### Album exclusions in Settings

The Excluded tracks tab queries the current account's canonical `track.album_hidden:true` selection in the chosen source, with 50-row pages, source/scan admission, refresh and explicit older-engine feedback. It does not reconstruct omissions from the resident annotation cache. The shared album checkbox/writer confirms re-inclusion before refreshing the list; source audio and saved playlists are unchanged. Tooltips state the available Include/Exclude action.

### Rated entities

The stable `rated` route is labelled Notes (Ratings in English) by default. Its controlled All / Albums / Tracks / Artists selector preserves the session’s minimum/maximum stars and catalog density. The default is All, with artists, then albums and tracks in separate groups; custom sidebar labels remain user-owned. Every result labels its actual kind (Album, Track or Artist) separately from its stars.

Album selection retains the existing maximum of the direct album and principal-artist ratings. The visible summary labels only the actual entity kind and score; inherited artist provenance does not add a second caption. Tracks and artists use only their own annotations. The result count follows the star filters in an always-mounted right-side count/action group. Reserved count space keeps the action buttons in place through initial loading, large counts and failures; narrow layouts retain a separate right-aligned row. Filled filter stars use the accent fill without an SVG stroke; empty stars retain their outline and keyboard focus remains visible. These result summaries are read-only; editing remains in the relevant detail page.

Tracks reuse Aède’s owner-private `/api/me/v1/search` with canonical track-rating bounds and safely quoted literal search text, paged by 50. The client does not fetch the whole track library or reproduce query semantics. Source, login, catalogue or rating changes retire pending replies and reset paging. Responses must match the retained scan (or the first admitted page when no scan is cached). A remote rating edit that removes the final page returns to page one. Track order remains the server’s catalogue order, so the reverse control is omitted for Tracks and All rather than reversing only the visible page. Album and artist results share alphabetical title/name sorting with Favourites. Their single-kind choices expose reverse; All always keeps these groups alphabetical and ignores a retained reverse preference. Track collection creation uses the same track query; album collection creation keeps its existing album/artist selection expression. Collection creation is unavailable for Artists and All because no matching artist-level membership contract is defined. No score is invented while annotation metadata is unavailable.

### Favourite entities

Favourites defaults to All, with Artists, Albums and Tracks in that order. Its type filter uses the same header and count alignment as Notes, with independent session memory and no rating bounds. Cards identify their kind without inventing stars. Editing favourites remains in the corresponding detail page.

Artists require their own favourite annotation. Album membership keeps the existing directly loved albums plus owned principal albums of favourite artists, deduplicated per edition and without guest-credit inheritance. The Tracks group requires each track’s own heart through `track.loved:true`; a bare `loved` would also include tracks inherited from albums/artists and is intentionally not used for this group. Quoted search text, source/login admission, 50-row windows, scan validation and emptied-last-page recovery share the same reader as Notes.

Artists and Albums use the same alphabetical/reverse ordering as Notes; in All both groups remain ascending regardless of the retained single-kind reverse setting. All and Tracks retain canonical track order and omit a misleading page-only reverse. Compact cards remain shared. Cover Flow is available for the Albums-only choice; switching type retains its preference while other groups use the common cards. Album collection creation retains the canonical browse expression, and track collection creation retains the exact track-only favourite query. Artist and mixed-type creation remain unavailable in this header. The existing player owns all starts/appends; this view adds no playback engine or query evaluator.

### Statistics

The sidebar exposes whole-library statistics independently of catalog filters: albums/compilations, tracks/files, distinct principal/credited artists, duration/bytes, genres/labels, orphan tracks, completeness, codecs, encoded quality classes, sample rates, decades, sourced origins, credit roles and artist/writer rankings. Every breakdown is bounded and independently paged. Server diagnostics report saved integrity and pending analysis counts without running new tasks. The local coverage section shows unknown metadata and available media; owner favourites, ratings, notes and tags stay separate. Offline values are labelled as public snapshot counts, never invented server totals. Refresh creates a new consistent scan epoch.

Detail return links sit at the far left of the catalog toolbar, vertically centered against the right-side view controls, outside the artist/album header. Artist headers blur only their translucent fallback surface when no banner is loaded; an available banner remains sharp. The attributed biography precedes discography, participations and personal annotations. Album artwork opens a native dialog with a large image, Escape/outside-click dismissal and keyboard focus restoration. Annotation headings and acknowledgements explicitly distinguish the artist from the album; no inheritance is implied.

FlacCompagnon results render measured SVG scales for loudness, dynamics, peaks, bit depth, cutoff, stereo and phase bands, plus a bounded retained-event timeline. Graphs mount only when a track detail is expanded. Missing values are unknown; stale results remain labelled. At most 1000 retained event positions are drawn and the total/retained/displayed counts remain distinct. Original-format track/album JSON downloads are reconstructed by Aède, including unknown retained fields. No measurement is generated by the renderer.

Catalog rails and their bounds apply only to catalog lists, never to individual artist/album pages. Returning to the catalog preserves the bounds. Personal page errors stay inside the content area; sidebar navigation remains usable.

Relations use an explicit local artist search and a bounded row of starting-point choices instead of a dropdown. The SVG has its own aspect ratio and never inherits icon dimensions. Statistics place overall totals first, integrity/saved analyses second and current-owner music third, before detailed metadata breakdowns. Cover-dialog initial focus goes to its title; keyboard focus on the close icon follows the full border.

Personal tags use removable pills, committed with Enter/comma or an explicit note/tag save. Suggestions are bounded prefix matches of previously saved current-account annotation tags, excluding selected values. Arrow keys choose suggestions; Escape dismisses them and IME composition is preserved. Pending text participates in dirty status and is included on save. No suggestion vocabulary is stored in the public cache or fetched from another owner.

Album track rows expose compact labelled analysis/spectrum icon toggles. Expanded analysis contains its JSON download icon; collapsed rows have no redundant result label or large vertical gap. Measurements use larger numeric typography and SVG dimensions independent of icons. Spectra can be hidden/reopened while their resident image is reused. Album analysis/generation controls and the complete-report download sit after the track list.

The connection form remembers only the last successful server/username in a versioned local preference, preserving malformed records and reporting storage failure. Passwords/tokens remain ephemeral. Tag tokens appear below their text field, with individual removal crosses. Only the field wrapper has a focus border; the inner native input has none. Restored album-cover keyboard focus follows the image edge with an inset outline.

## Detail backdrops, relations and analysis reading

Artist backgrounds start after the banner and use a sticky layer within the artist body: they scroll to the measured lower edge of the fixed catalogue toolbar, then remain there until the artist body's bottom. Their height follows the available content viewport below that toolbar, including window resizing. The banner stays sharp; only the no-banner header uses backdrop blur.

Relations use bounded Fibonacci-sphere geometry with yaw/pitch/perspective/depth ordering, pointer rotation, wheel/button zoom and keyboard alternatives. SVG rendering remains local and idle without an animation loop or new dependency. Depth/orbits are decorative placement, not a musical-proximity metric; edge weights and provenance retain Aède's collaboration meaning and the link list remains accessible.

FlacCompagnon reading separates MD5 integrity, authenticity-detection findings and passages to audition. Missing checks stay unknown; obsolete/unconfirmed reports never verify the current source. Clean means no finding in completed checks, not proof of provenance or perceived quality. Values and neutral measurement bars describe level/dynamics rather than a score. Definitions are taken from the local FlacCompagnon source contract, including `Match`, `Mismatch`, `NoSignature`, `Present`, `Error` and `Clean`/`Flagged`/`Not analyzed`.

Every relationship node retains a visible name. Dense graphs place the names in separate perimeter rows with thin leader lines; the centre label paints above neighbours. Node shading darkens with projected distance from the visual centre, without claiming musical proximity. The accessible list remains available.

Detail return controls follow the actual originating page, including its scroll position and active sidebar section. Hash history is stored per entry; a direct detail link has a safe artist/album catalog fallback. Album artist names are explicit links to their own pages. Album tracks are grouped by nullable server disc numbers, preserve per-disc numbering and absolute queue indices, and load lightweight pages before fetching expanded analysis bodies. Retained report coverage lists missing measurements without substituting other tracks or inferred zeroes.

The footer uses equal outer columns around the transport so its centre is independent of title length. Statistic tiles wrap as whole tiles with content-sized minimum widths; each measurement and unit remains on one line.

Album actions share icon-only controls beside the track heading. Footer Play is the album start action; track-level Play remains independent. Album artist links use the same undecorated hover style as cards. Return arrows are inline SVG aligned with text. Native context menus are suppressed within the application surface. Statistic tiles keep a common preferred width without stretching an orphan tile across the row. Expanded spectra expose explicit collision-safe native image download, alongside the retained analysis JSON export.

Album years are explicit metadata actions: a known year opens Albums with the year rail enabled at that exact year, clearing unrelated browsing criteria. This displays all catalog releases from that year rather than only the previously selected artist or facet. Unknown years are not clickable. Annotation pencils stay next to the notes/tags heading, and editing actions have a wrapping spaced row. Recent additions use a sparkle icon independently of history.

The top search magnifier links to the advanced-search workspace, with a permanent small Advanced label for discovery; ordinary typing retains the catalogue search. Settings tabs reserve space below their labels for the horizontal scrollbar. The footer dedicates a wider responsive centre column to the complete-track waveform without changing its height or centring of transport. Playback queue rows show a six-dot drag grip; up/down arrow keys on the grip preserve accessible manual ordering without visible arrow buttons.

Cover Flow side-cover taps retain their original anchor target and animate that cover to the front; the front cover still opens its album. Pointer capture begins only after a six-pixel drag threshold, so a simple click is not retargeted to the stage. Repetition is unavailable whenever music playback is inactive, including connected-but-idle libraries.

Playback-footer album/track links use the same origin history as catalogue links. Returning restores the exact preceding page and its scroll, including the Playback workspace; utility pages have their own translated names rather than a generic catalogue label. Track detail keeps its independent title Play action beside the metadata and no playback overlay on its album cover.

Themed choice popups reveal the selected row on opening and keep keyboard destinations visible. A bounded accent-insensitive prefix expires after a brief pause; repeated letters cycle enabled matches. Composing input and modified keys retain their platform behavior. Radio failed country searches clear previous-country results rather than presenting them as current answers.

## Shared footer clearance

All three transports use a shared 96 px footer grid row with centred outer columns and unchanged 38 px controls / 28 px timeline rows. The content-height fallback follows the same footer variable so artist backgrounds and full-height views stop above it. Browser acceptance measures at least 10 px below the timeline and aligned left/right centres.

## Bounded settings lists and track results

Navigation collections and local scan exclusions use one keyboard-accessible fixed-height object list with single selection, visible overflow, selected-row reveal and padded empty state. Collections sit to the right of the bounded menu editor, below it on narrow screens. Dragging from that list creates a shortcut at the chosen menu position; menu and exclusion reordering retain their keyboard alternatives. See [collection identity/admission](collection-menus.md) and [exclusion persistence](local-engine.md#local-scan-exclusions).

Expanded FlacCompagnon results start directly with the report frame, without a duplicate outer title. The audio-integrity box has square left corners along its colored border. The spectrum encloses its title, download action and retained image inside a 20px padded, 1px bordered panel, with a 16px heading/content gap. Both result frames begin at the same disclosure offset. These controls do not trigger a new analysis, image acquisition policy or download automatically.

Navigation headings have no icon or reserved icon slot; unnamed spacer rows retain controls but no icon or label. Naming a spacer gives it the same uppercase group-title presentation as built-in headings; clearing its name restores blank space. Group names start in the ordinary menu icon lane rather than after an empty icon. Menu and object-list grips use pointer capture, a five-pixel threshold and the queue-style translucent floating row. Collection names are canonical in Aède and follow immutable IDs in both editing views; the picker has neither an alias field nor a permanent refresh action.

Navigation's collection Add action uses the same 16px list-to-button gap as the menu actions. Menu drag grips have no visible border or background while retaining keyboard focus indication. Spacer removal stays at the right edge of the name slot, immediately before the movement arrows. The shared Lucide adapter gives Stop an optical inset of about 14% in every context without changing button dimensions or click targets.

Albums and pinned collections use the same **album catalog**, including the shell header, filters and Cover Flow/grid/compact controls. Counts and filter resets stay within the pinned collection. Its loader is centered in the remaining content area. The shortcut reset action uses text alone; icon-only refresh actions elsewhere retain their shared centered button treatment.

Album catalog presentation controls select List, Grid or Cover Flow explicitly, with Grid between the other two. Compilations also supports Cover Flow while retaining Grid by default. Composers uses the same three-choice control. Choices survive navigation within the current session per view/collection menu; they do not change saved collection rules. Cover size is available in List and Grid, with responsive artwork in narrow list rows, and disabled in Cover Flow. Play uses Lucide’s unmodified optical balance with its SVG canvas centered in the button, including cover overlays and standalone actions. The old pixel translations are removed; click targets keep their original dimensions. Empty spacers retain the full flexible name lane so their pencil stays immediately before Trash, and editing uses that same lane.

Editorial artist rows omit artist-level Play and queue-append controls. Each album preview exposes a centered Play button on hover or keyboard focus, always visible on touch-only surfaces. Playback targets that album through the shared admission controller, independently of its detail link; no append button is added. Their album previews use the artist-list container width: three above 900px, two from 621px through 900px, one from 521px through 620px, and no previews on narrower lists so identity remains readable. Each visible cover remains an independent album link. The Collections manager places the expansion eye before the collection name; duration, rename, removal and playback remain after it. Collapsed collections are not evaluated.

The enlarged-cover dialog centers both the resident image and its missing-cover fallback within the complete dialog width, independently of a long album title. Titles wrap without shrinking the Close action. Compilations shares the account-private incomplete-album corner marker with Albums and Composers in Grid, List and Cover Flow; missing completion answers remain unknown and have no marker.

The catalogue footer offers Pause for an accepted stream while buffering (`connecting`), as well as during playback. It never interprets that state as another start. The actual native state remains authoritative; startup and unacknowledged commands retain their admission lock. Local buffering snapshots use the active 60ms cadence to reduce transition lag; paused/other snapshots and HQPlayer keep 250ms.

The album-row presentation is labelled **Liste compacte** (**Compact list**) and uses the same List glyph in Albums, Compilations, Genres and Composers. The year sits below the title, with the metadata group vertically centered against the artwork. Add/Play are siblings of the cover link, over the cover rather than at the row end: Add on the left, Play on the right. Reveal both on cover hover or keyboard focus, keep them visible on touch-only surfaces, and scale them against the actual responsive cover width. The existing playback/queue admission and independent detail navigation remain shared.

Label detail pages display their owned albums in a grid, independently of the originating catalog presentation. Their album toolbar retains only reverse sorting and collection creation; no alphabet/year rails or compact-view action is shown. All dated and undated owned releases remain included. A collection created here follows the label without hidden date or alphabet restrictions.

Sort and display controls survive page navigation for the App session. A shell-owned typed memory retains Labels sorting/direction, label album direction, personal album layouts/sorting, Collections direction, analysis sorting, diagnostic severity, Encyclopedia mode/language/category, Relations mode, M3U source tab and playback queue/lyric visibility. Catalog reverse sorting is independent per view or collection menu. Existing durable artist/artwork/visualizer preferences keep their storage contract. This memory stores display values only, never results, entity selections, drafts, credentials or pending commands; a new App starts a new session. Private reads, permission checks and account-replacement cleanup remain owned by their original controllers.

## Playback presentation

Suspended dust belongs to the canonical EQ plot rather than the Playback scene selector. The shared UI owns one resident field/painter with depth-dependent size and opacity, driven by the existing four consumed-band envelopes. It adds no analyser or processing path. Its 30 Hz canvas stops on pause, hidden/offscreen views and reduced motion; resize/theme/cleanup remain bounded. The distinct dotted control-point line joins Aède-supplied handle coordinates; cyan/orange curves remain the actual core-calculated left/right frequency responses. The control line is not a filter-response approximation. A previously saved mistaken `dust` playback choice restores Sphere.

The left action before Queue switches the Playback workspace into an immersive App view, hiding other App chrome without changing the operating-system window. A second click, Escape (outside active dialogs) or leaving the page restores it. The queue and its download activity remain accessible. Ordinary frequency bars and segmented terminal-style bars share the solid current accent; Aède’s terminal component uses the same default RGB tone with monochrome support. Continuous bars add white crests with a short hold, accelerated fall and finite fade, reset on track replacement/backward seek. Animation stops during pause/hidden/reduced motion. The bottom transport artist is raised a further two pixels without moving its title; the Playback header uses a compact title line height and no extra paragraph margin, including wrapped titles. Folder favourite buttons retain their neutral surface; only an active filled star uses the accent.

Plain PCM (`Sans DSP`) can be selected without a live connection and in the Web interface. The mode picker routes HQPlayer through the existing output controller rather than a DSP policy. A connected HQPlayer remains selectable; without a connection, its choice opens Settings → Playback. Leaving HQPlayer first retires that output, then changes the local policy only if retirement succeeds in the same owner lifetime. Busy changes and CD’s fixed plain route remain locked; Web explicitly explains that DSP/HQPlayer require the native App.

## EQ interaction and untimed lyrics

The canonical EQ backdrop keeps one animation clock while the playing value stays true, even as native audio snapshots are replaced. Play/pause, visibility and reduced-motion changes still own animation admission. Q-width gestures reserve the SVG plot against native touch panning and always inspect the final release position after the initial movement threshold; explicit cancellation restores the draft. Q changes the filter response while the dotted guide connects its control centres. Parametric columns have stable geometry across translated filter captions. Shared selectors retain ancestor scroll positions on focus and scroll only their own popup when revealing a keyboard choice. Untimed lyric Previous/Next and the phrase counter sit at the top of the Playback scene.

Artist current-track summaries reserve a 24 px top margin after biography content. History rows use 1 rem titles with their own specificity above generic personal-list button sizing; visit details share a right edge and wrap within bounded width. Album inclusion checkboxes retain normal pointer/keyboard behavior with a dark neutral accent, rather than the bright global accent.
