# Component fixture provenance

`native-spectrum-1200.png` and `native-spectrum-1800.png` are unmodified outputs of Aède's test-only `tools/native-platform/acceptance_tests.rs` renderer case, generated from the original shared `ramp.ape` fixture with the actual FlacCompagnon Rust analyzer/PNG renderer. Plot sizes are 1200×627 and 1800×940; complete framed PNGs are 1448×903 and 2048×1216. Set `NATIVE_AUDIO_CAPTURE_DIR` during that acceptance run to regenerate them. They contain fictional titles and generated audio only. The explorer displays and downloads the same bytes; it does not re-encode an image or start an analysis job.

## Equalizer inspection fixtures

`equalizer-views.json` was refreshed from the current Aède source through `PlaybackProfile::parse()`, `PlaybackProfile::document()` and `aede_autoeq::editor_reply(profile, Some(48000), None)`. This pure inspection includes the current shared editor/catalogue capabilities and never opens the network. No response mathematics is implemented in Storybook.

Configurations, in order: neutral eight slots; enabled eight slots; enabled sixteen retained slots with slot 16 at −4 dB but only eight selected; the same sixteen selected; graphic 31 with the 1 kHz gain at +3 dB. All other controls use SDK defaults. These isolated stories admit only the recorded controls and 48 kHz display clock. Arbitrary inspection requires the native shared core.

To regenerate, create these five `PlaybackProfile` values with `legacy: false`, use `Band::default()` to extend the retained parameter slots, and serialize each pair as `{ "document": profile.document()?, "view": profile.equalizer_view(48000)? }`. Responses are generated data, not renderer calculations.

`equalizer-point.json` records a pure native keyboard operation for `Settings/Equalization/InteractiveCurve`. Start with `PlaybackProfile::neutral()`, enable the EQ and set zero-based band 5 to +3 dB. Serialize its document and the 48 kHz `aede_autoeq::editor_reply` inspection, then record the request `{ "action": "equalizer_point", "sample_rate": 48000, "channel": 0, "band": 5, "key": "ArrowUp", "fine": false, "adjust_q": false }` and the reply from `editor_reply(profile, None, Some(request))`. The browser verifies the exact forwarded request and updated +3.5 dB control; it never computes another response curve.
