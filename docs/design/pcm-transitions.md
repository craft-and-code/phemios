# PCM continuity and transport clicks

Gapless playback preserves the complete decoded sequence across compatible natural track joins. It requires neither a crossfade nor EQ. Source audio and tags are never modified.

## Original clock in ordinary playback

For explicit native music playback without effects, Phémios reads the selected track's existing Aède detail and prefers its admitted 8–192 kHz PCM clock when the selected device exposes that clock. A retained album output then receives compatible tracks at that same clock. This avoids an unnecessary server conversion from CD-rate 44.1 kHz to a device default of 48 kHz independently for every voice. A different or unknown source clock retains format adaptation; an unavailable preferred clock retains the device default. CD playback still requires its exact 44.1 kHz route. DSP and original-bit DoP do not use this metadata hint. Queued controls precede device admission, including controls received during the metadata read.

This addresses the avoidable matching-clock case, not every resampled playlist. If the output cannot accept the source clock, independently converted visits can still differ at joins from one continuously converted album. A persistent conversion group across authenticated visits remains necessary for a general guarantee in that case. Mixed source formats and physical output scheduling require separate qualification.

An offline, read-only probe of a CD-rate FLAC album found no exceptional sample step at the exact nine FLAC joins. At join 9→10, the actual shared 44.1→48 kHz converter differed by about 0.00485 full scale (−46.3 dBFS peak) when restarted at the join instead of processing the joined source continuously. This establishes a software mechanism; it does not prove that a particular audible click in an installed player came from that mechanism. Original recordings are not included in repository fixtures.

## Explicit PCM actions

The existing five-millisecond transition policy is used only for interruptions and explicitly opened segments. On pause/Stop, callbacks taper their retained last PCM frame to zero without consuming or acknowledging queued music. Native suspension waits for a callback-confirmed silent tail and the host timestamp's estimated playback of preceding nonzero buffers. A later zero-only callback cannot shorten that deadline. Failure and a one-second timeout remain visible errors; this is a software estimate, not a DAC acknowledgement.

Explicit Play/resume/output replacement arms a five-millisecond linear gain rise on the new PCM stream. Natural track transitions within the retained stream do not rearm it. The fade changes amplitude briefly at a user control boundary; it is not an always-on frequency filter or a crossfade between album tracks. Original samples remain in the source files. DoP carrier words never pass through PCM gain or these ramps, and strict bit-perfect output remains separate.

The native signed 24-bit conversion also bounds the positive full-scale endpoint to its representable maximum (8,388,607). The float endpoint +1 would otherwise produce the out-of-range raw value 8,388,608 through the sample library. Other representable values and float output remain unchanged.

## Verification and references

Synthetic continuous PCM is compared bit for bit across arbitrary track cuts, including nonzero joins. Callback tests retain the original frame counts, prove the explicit start ramp settles once, and verify unchanged later joins. Mock-clock tests prevent native pause before the queued ramp deadline and retain callback/device failures. Metadata tests cover the original clock, fallback eligibility, reference mismatch and cancellation before device opening. No product App, DAC, listening capture or installed IINA configuration is changed by source verification.

[JUCE's smoothing documentation](https://docs.juce.com/master/classjuce_1_1SmoothedValue.html) describes sample-by-sample linear gain smoothing to avoid glitches; multiplicative smoothing cannot reach zero. [PortAudio's stream lifecycle](https://files.portaudio.com/docs/v19-doxydocs/start_stop_abort.html) distinguishes completing pending playback from aborting it. [mpv's gapless option](https://mpv.io/manual/stable/#options-gapless-audio) keeps a compatible audio output open but notes that starvation can still break continuity. The implementation here reuses existing Rust/CPAL components and adds no product dependency.
