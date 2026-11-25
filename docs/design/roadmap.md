# Incremental roadmap

1. **Foundation** — SolidJS/TypeScript/Vite, Tauri shell, independent core, typed bridge, minimal capabilities and lockfiles.
2. **Engineering configuration** — EditorConfig/Prettier, lint, behavioral tests, authoritative checks, project instructions and documentation.
3. **Offline library shell** — Aède identity, hideable navigation, artist/album browsing, year/alphabet/both rails, drag movement, inclusive filtering and explicit demonstration data.
4. **Read integration and artwork** — authenticate to Aède, pagination/events, native artwork/prose contract, persistent artwork cache, virtualized working set and cold/warm scroll benchmarks.
5. **Personal/library pages** — full artist/album pages, provenance, annotations, collections, ordered server playlists and M3U downloads, broad owner-scoped search, visual Markdown notes and whole-library statistics.
6. **Discovery** — rotating/zooming country globe with bundled geographical data; bounded, attributed relationship graph; keyboard alternatives.
7. **Playback and analysis** — output capabilities, volume, consumption-clock PCM, synchronized lyrics, signal visualization, explicit FlacCompagnon/spectrum tasks and direct results display.
8. **External player export** — mounted-device discovery, existing destination selection, dry-run, conversion/verification options, cancellation/resume and real transfer acceptance through Aède's rules.
9. **Release acceptance** — platform builds, revocation/account isolation, cache lifecycle, measured large-library behavior, native/physical output and external-drive checks.

Each coherent part gets its own verified commit. These phases are implementation boundaries, not claims that server or physical acceptance already passed.

Phases 1–3 are implemented. Phases 4–7 now include account-scoped synchronization and caches, evaluated/manual collections, credit pages, provenance, native PCM playback, repeat/shuffle, synchronized lyrics and effects. Phase 8 includes native transfer workflows and their explicit planning/verification contracts. Release acceptance remains scoped by platform and hardware. See [current state](../coding/current-state.md), [native integration](native-integration.md) and [UI acceptance](../coding/ui-acceptance.md) for verified behavior and remaining checks. The numbered phases above describe the development sequence.

## Dedicated playback work

Playback is a separate implementation milestone, with coherent verified commits for Aède playback/state capabilities, narrow native wiring, player UI/queue/transport, physical output/volume, then consumed-time lyrics/visual effects. First document the available Aède routes and route-specific capabilities; do not infer a playable frontend service from CLI support. Verify actual consumed PCM, output selection, pause/seek/queue, disconnect/cancellation and confirmed history on the host before enabling their controls. Analysis presentation changes do not claim playback integration.
