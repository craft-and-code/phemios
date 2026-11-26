# Component fixture provenance

`native-spectrum-1200.png` and `native-spectrum-1800.png` are unmodified outputs of Aède's test-only `tools/native-platform/acceptance_tests.rs` renderer case, generated from the original shared `ramp.ape` fixture with the actual FlacCompagnon Rust analyzer/PNG renderer. Plot sizes are 1200×627 and 1800×940; complete framed PNGs are 1448×903 and 2048×1216. Set `NATIVE_AUDIO_CAPTURE_DIR` during that acceptance run to regenerate them. They contain fictional titles and generated audio only. The explorer displays and downloads the same bytes; it does not re-encode an image or start an analysis job.

## Equalizer inspection fixtures

`equalizer-views.json` was refreshed from the current Aède source through `PlaybackProfile::parse()`, `PlaybackProfile::document()` and `aede_autoeq::editor_reply(profile, Some(48000), None)`. This pure inspection includes the current shared editor/catalogue capabilities and never opens the network. No response mathematics is implemented in Storybook.

Configurations, in order: neutral eight slots; enabled eight slots; enabled sixteen retained slots with slot 16 at −4 dB but only eight selected; the same sixteen selected; graphic 31 with the 1 kHz gain at +3 dB. All other controls use SDK defaults. These isolated stories admit only the recorded controls and 48 kHz display clock. Arbitrary inspection requires the native shared core.

To regenerate, create these five `PlaybackProfile` values with `legacy: false`, use `Band::default()` to extend the retained parameter slots, and serialize each pair as `{ "document": profile.document()?, "view": profile.equalizer_view(48000)? }`. Responses are generated data, not renderer calculations.

`equalizer-point.json` records a pure native keyboard operation for `Settings/Equalization/InteractiveCurve`. Start with `PlaybackProfile::neutral()`, enable the EQ and set zero-based band 5 to +3 dB. Serialize its document and the 48 kHz `aede_autoeq::editor_reply` inspection, then record the request `{ "action": "equalizer_point", "sample_rate": 48000, "channel": 0, "band": 5, "key": "ArrowUp", "fine": false, "adjust_q": false }` and the reply from `editor_reply(profile, None, Some(request))`. The browser verifies the exact forwarded request and updated +3.5 dB control; it never computes another response curve.

## Artist magazine previews

`artist-magazine-photo.png` is an AI-generated illustration created for the fictional Camille Laurent & The Northern Lights fixture on 2026-11-25. It depicts no identified real artist. The fictional biography and catalogue in `src/library/artist-report-magazine.test-fixtures.ts` exist only for tests and previews, never for a real artist export.

The eight JPEGs under `src/assets/artist-reports/` are the first two pages of those four actual PDF editions. Regenerate examples by setting `PHEMIOS_PDF_EVIDENCE` to a disposable folder when running `artist-report-magazine.test.ts`, then use Poppler `pdftoppm -f 1 -l 1 -singlefile -scale-to 650 -jpeg -jpegopt quality=87` (and page 2) for the cover/interior assets. Preview pictures use the same PDF code and embedded fonts as exports. They contain no account, library or online-provider data.

The optional `PHEMIOS_ARTIST_MEDIA_EVIDENCE` folder holds a separate public-provider proof: `artist_photos`’ explicitly ignored network probe can save its credited photo reply there, and the public CAA front for Dummy is saved beside it. `artist-report-media.test-fixtures.ts` then exercises exact missing-cover placement in all four PDFs. The text explicitly identifies a technical proof, and the Missing status is simulated; it contains no real account or library snapshot. Those downloaded public photographs and covers are not shipped as application fixtures.

## MTV retained-player fixture

`mtv-player/` contains a local synthetic frame and counter for the retained MTV scenario. It implements only the public-player message handshake, pause/play state and an advancing fictional clock; it never plays audio or contacts YouTube, TIDAL, Aède or a native host. Storybook serves only this dedicated folder at `/mtv-fixture`. `mtv-player.ts` supplies its same-origin URL. The scenario uses production MTV/TIDAL controls and waveform styles to check related-document frame/time retention, selector event/portal ownership and handoff presentation; it does not qualify provider playback or sound.
