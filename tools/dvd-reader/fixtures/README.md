# Synthetic interactive DVD

These original PNG button overlays and authoring XML contain no third-party work or user/library data. `generate.sh` creates a PAL DVD with one interactive Play button, a ten-second green title, a 440 Hz tone and three chapters. It never installs tools or modifies existing media. Supply a new disposable output directory; FFmpeg, dvdauthor and spumux must already be available (or set `DVDAUTHOR`/`SPUMUX` to explicit test-tool paths).

```sh
bash tools/dvd-reader/fixtures/generate.sh /tmp/phemios-dvd-fixture
# macOS: turn the same structure into an ISO without mounting it.
hdiutil makehybrid -iso -udf -o /tmp/phemios-dvd-fixture.iso /tmp/phemios-dvd-fixture/disc
node scripts/prepare-dvd.mjs
node scripts/prepare-dvd-reader.mjs --dev
cargo run -p phemios-dvd --example reader_check -- /tmp/phemios-dvd-fixture/disc /absolute/runtime/lib/libvlc.dylib "/absolute/phemios-dvd-reader.app/Contents/MacOS/phemios-dvd-reader"
```

Repeat the reader check with the ISO path. It opens a native window but no audio device or account. Success requires observed menu activation, chapter change, nonzero decoded PCM and video pictures. Regular unit tests do not depend on VLC, the authoring tools or a desktop session. See [design and acceptance limits](../../../docs/design/dvd-playback.md).

## Synthetic Blu-ray folder

`bluray.py` writes an original decrypted `BDMV` folder whose single programme spans two clips. FFmpeg must be available. The check opens the native window without an audio device and reports chapters, seeking and the time taken across the clip boundary.

```sh
python3 tools/dvd-reader/fixtures/bluray.py /tmp/phemios-bluray-fixture
cargo run -p phemios-dvd --features bluray --example bluray_check -- /tmp/phemios-bluray-fixture /absolute/runtime/lib/libvlc.dylib "/absolute/phemios-dvd-reader.app/Contents/MacOS/phemios-dvd-reader"
```

## Native precision corpus

`generate-pcm.sh <new-directory> <rate> <channels> [16|24]` writes an original deterministic WAV with distinct channel values and active low bits, then authors a real LPCM DVD. The source audio is ten seconds; the video has one extra second so completion is not confused with a title/menu presentation boundary. `reader_check` accepts expected native rate and WAVE mask followed by `linear`; it compares every delivered sample, checks speaker order and the shared DSP identity at unity, and requires the exact ten-second source frame count. It opens no audio device. The fixture's test signals are not intended for physical speakers.

```sh
bash tools/dvd-reader/fixtures/generate-pcm.sh /tmp/dvd-pcm96 96000 2 24
cargo run -p phemios-dvd --example reader_check -- /tmp/dvd-pcm96/disc /absolute/runtime/lib/libvlc.dylib "/absolute/phemios-dvd-reader.app/Contents/MacOS/phemios-dvd-reader" 96000 3 linear
```

Use `48000 1 24` and expected mask `4` for conventional front-centre mono; the source words remain exact and the verifier checks the established duplication into the front stereo pair. Use `48000 6 16` or `48000 6 24` and expected mask `63` for six-channel PCM. Each source has three chapters/cells: linear playback must retain every original frame across those boundaries, not only decoded values within one cell. A first activation is sent only once while title observation catches up; repeatedly activating the DVD menu during asynchronous setup would itself clear valid title audio. The original menu/chapter recipe remains a separate interactive/lease-retirement check.

The authoring recipe corrects only the generated MPEG's LPCM PES frame counts, first-access-unit byte pointers and timestamps before dvdauthor. [FFmpeg's MPEG muxer](https://raw.githubusercontent.com/FFmpeg/FFmpeg/master/libavformat/mpegenc.c) writes fixed placeholders for the LPCM frame count/pointer, which cannot establish a meaningful midstream multichannel PCM24 seek test. `fix-lpcm-pes.py` preserves every encoded audio payload byte; independent decoding and the native exact-word check retain the original WAV. No user media is processed by this test recipe.

## Signed LPCM extraction

Run `python3 tools/dvd-reader/fixtures/check-lpcm.py /path/to/unmodified/vlc-3.0.24` with the source archive verified by `scripts/prepare-dvd-pcm.mjs`. The check applies the shipped patch in a disposable directory and compiles its actual VOB extractor with optimization and UndefinedBehaviorSanitizer. Six cases compare exact positive/negative 20/24-bit words for mono, stereo and multichannel grouping. It reproduced signed-left-shift undefined behavior before the unsigned assembly fix. It needs a sanitizer-capable C compiler (`CC`, otherwise `cc`); it performs no playback or download. This complements the complete native DVD fixtures rather than replacing their rate, channel order and frame-count checks.

## Switching native audio tracks

`generate-dual-pcm.sh <new-directory>` reuses the single-programme recipe, then writes an additional `dual-disc` with independently authored stereo LPCM tracks at 48 kHz/16 bits and 96 kHz/24 bits. Both original WAV programmes remain in the disposable directory. Each LPCM substream receives its own PES access-unit/timestamp correction (`fix-lpcm-pes.py <mpeg> 0xa0` and `0xa1`), without modifying audio payload bytes.

```sh
bash tools/dvd-reader/fixtures/generate-dual-pcm.sh /tmp/dvd-dual-pcm
cargo run -p phemios-dvd --example reader_check -- /tmp/dvd-dual-pcm/dual-disc /absolute/runtime/lib/libvlc.dylib "/absolute/phemios-dvd-reader.app/Contents/MacOS/phemios-dvd-reader" 48000 3 switch
```

The `switch` scenario selects the second audio track and returns to the first. It requires both actual decoder formats, two acknowledged selections and at least 9,600 returned original-track frames. Each checked source word, speaker association and native DSP clock is verified; the silent compressed menu is distinct from the original LPCM programmes. The final log includes `audio_switches=2` and a nonzero `back_frames` count. Explicit switches intentionally select partial programmes, so the single-stream ten-second frame-count assertion remains exclusive to `linear` mode. Existing interactive mode still checks chapters and output retirement/resume. No scenario opens an audio device or uses an account.

## Timeline seeking

Use `reader_check` with the expected clock/mask and `seek` after authoring one of the ten-second native PCM fixtures. It follows the footer's pause → seek → play sequence at 5, 1 and 7 seconds. Each jump must reach the requested neighbourhood while playing and supply new PCM; the result requires `confirmed_seeks=3`. After the third confirmed jump it pauses for 250 ms, requires an acknowledged paused state, retained position and no emitted PCM, then resumes. Acceptance additionally requires at least 9,600 frames after that resumption (`resumed_frames`), with no decoder error. The existing checker still compares every received original word/speaker and the neutral shared DSP output. Explicit jumps select partial programmes, so the complete-frame-count requirement remains exclusive to linear playback.

```sh
cargo run -p phemios-dvd --example reader_check -- /tmp/dvd-pcm96/disc /absolute/runtime/lib/libvlc.dylib "/absolute/phemios-dvd-reader.app/Contents/MacOS/phemios-dvd-reader" 96000 3 seek
```

This decoder/pipe scenario opens no audio device. The native host's separate lease regression covers the watchdog transition while the audio output is recreated; decoder-only seeking cannot establish that host transition or physical receiver acceptance.
