# Original DSD playback over DoP

The default catalogue route remains Aède PCM → Phémios CPAL. The explicit desktop `dop` policy requests original DSD bits and owns a separate exclusive native output. It does not put DoP words in the float ring, download the complete file, resample, normalize, mix, ramp or apply a software volume. Browser, optical/CUE, radio, podcast and HQPlayer routes remain separate.

## Admission and user contract

`native_dsd_dop` identifies a compatible native bridge; the exact Aède source must advertise `dsd_original_playback`. Missing/unknown capabilities refuse startup before original-bit transport. A capability is software evidence, never DAC qualification. The process-only policy and exact `@dop/<native-id>` selector are neither an account preference nor a browser route. Device discovery uses the shared DoP inventory, never CPAL's default. Entering/leaving the policy first retires the former owner; PCM processing-mode changes retain their existing hot behavior.

The initial scope is uncompressed DSF/DFF DSD64/128 mono/stereo. The shared sink duplicates mono bit-for-bit to stereo and frames the original words with DoP markers. CoreAudio exclusive, WASAPI exclusive and ALSA hardware admission are implemented in `aede-audio`; driver and physical acceptance remain separate. An unsupported source/device fails explicitly without PCM fallback. Volume belongs to the DAC. Mute substitutes framed DSD silence without scaling the source. PCM meters/spectrum and underrun counters are not reused as DSD measurements.

## Wire, buffering and clocks

The authenticated one-track WebSocket sends `start` with `interactive:true`, `normalize:"off"`, `dsd_output:"dop"`; it omits PCM rate, gain and DSP fields. `dsd16le` declares original mono/stereo channels, exact `source_rate`, `source_samples` and `position_samples`; `sample_rate` is the carrier (`source_rate/16`). Each little-endian u16 contains sixteen original bits, oldest at bit15, without 05/FA markers. Headers validate reference, rate/channels, lengths, clocks and exact position; PCM data cannot be interpreted as DSD.

The visit owns one packet of at most 32 KiB and the shared sink's half-second source-word ring. Backpressure prevents reading another packet while one remains pending. Hardware opens only after bounded prefill or a verified short EOF. No full-track buffer or detached downloader is introduced. One socket/output per queue occurrence permits DSD64↔128 transitions by retirement and re-admission. This path does not claim PCM gapless continuity.

Acknowledgments count original carrier frames actually handed to native output, including a padded last frame. Private exact source positions clamp padding to the original bit count. Milliseconds are presentation only. Final ACK waits for validated server EOF and successful native completion/drain/restoration. Pause/output replacement closes the old sink before reading its final position and ACK, capturing an already in-flight native write. Failed cleanup still sends the truthful consumed Stop count; Aède marks that non-natural visit incomplete. Both native and history errors remain visible. After the final ACK seals the visit, a queued transport action waits for history confirmation/close and returns to the actor without sending a new command into the completed epoch. Confirmation failures remain errors and do not trigger a late Stop.

## Controls and ownership

The existing actor retains queue/repeat/shuffle, occurrence identity, session admission and Stop/Clear ownership. Exact cursor state belongs to the current reference and queue occurrence, survives Pause/output replacement, and clears on jump, track advance or replacement owner. Resume seeks by aligned `position_samples`, even when the displayed position is 0 ms. Only exact EOF may be unaligned. Old-epoch packets are discarded until reset and a consistent new format. A seek closes the old native owner first and includes its final consumed count. Stop/Pause during reset closes the socket immediately rather than sending an old-epoch command; no output is admitted before the new format.

Frontend capability IO belongs to its initiating source before its first await. Logout/Clear retires pending requests and no late response starts playback. Native admission rechecks queue/reference/occurrence before output opens. Gain/crossfade and cross-family output mutations are rejected for an active original-bit owner. The footer labels the admitted transport and source/carrier clocks, independently of a desired future policy. A focused Play/Stop button keeps its native Space action; global Space applies outside focused interactive/editing/dialog controls.

## Verification boundary

Sibling Rust tests run real loopback WebSockets with a mock native sink: original words across both clocks and channel counts, tail/ACK accounting, exact-bit resume, closure before final ACK, delayed drain, malformed/PCM/truncated input and cancellation during reset. Frontend tests cover native/server capabilities, explicit selector, no gain/DSP setup, mute, logout races and return to PCM. Component explorer interaction covers real mouse and focused-key activation. Source checks do not rebuild or replace the product App/embedded engine; actual OS/DAC playback and digital-output capture remain required before claiming hardware acceptance.
