# Preferred album editions

The Album hero displays the shared ChoiceSelect only when Aède advertises `preferred_album_editions` and returns multiple local editions. The default option means the displayed edition; an explicit preference is stored privately in Aède, not localStorage or audio tags. Selecting it does not start or change current playback.

Aède owns release-group membership, persistence, reset and ambiguity handling. Phémios validates response identity/source and presents date, medium and catalogue number; identical labels also show the folder suffix. An imported conflict remains visible as a warning with an enabled selector; choosing an edition or the no-preference option repairs it through Aède. A different library's choice is refused by the existing source-mapping boundary. Older engines omit the control.

Implicit whole-album playback opts into the engine's preferred-edition query. Explicit track/CD playback and saved queues retain their identities. Manual collection editing opts out; file-copy selection uses the owner-neutral original selection before the existing export policy. M3U creation retains its requested release. No client title-based grouping or preference algorithm is added. A paused album resumes only after the resolved edition still matches; otherwise the preferred edition starts normally.

Source tests cover response validation, exact versus implicit launch and paused replacement. The real ChoiceSelect browser story covers selection, long labels, containment at wide/390 px and disabled state. These source/browser changes require a subsequent matching Phémios/Aède delivery; no installed App is rebuilt here.

## Edition comparison

With two or more local editions and an engine that advertises `comparison_available`, Album opens a two-column dialog. Each chooser excludes the edition selected in the other column. Aède validates both references in the same source and release group, then returns aligned tracks, source formats, analysis coverage and retained album measurements. Aède pairs unique shared recording IDs, then unique titles per disc, then unique track numbers per disc. Each bonus keeps its own row when the other edition has no counterpart. Exact disc/track positions and durations remain visible. EAC uses the existing edition-scoped read without starting verification.

The comparison's default button uses the same account-owned write as the Album chooser. Both controls consume the validated write response without waiting on a second read, and the write leaves the current playback alone. Storybook covers the two-column layout, choosing an alternative, changing the preferred edition and closing with Escape.

The Album page uses its existing preferred-edition dropdown and comparison action as the local edition controls. It omits the redundant release-group link, including for single-edition albums. Canonical release-group pages remain available through graph navigation and search.
