# Output listening profiles and endpoint level

## Ownership and user flow

The footer's Audio settings panel selects a named listening profile from Aède's existing native preset library. Playback view → DSP provides saving, save-as, restoring a saved profile, and the existing full library for renaming/importing/exporting/deleting presets. Multiple headphone/speaker profiles can use the same DAC; the user chooses the current use, and the last acknowledged bound profile is recalled when selecting that physical output again.

Associations and the last output/mode are machine-local WebView preferences, separately keyed by the active interface account. They contain only exact native preset/device IDs and playback policy, never a volume, IR coefficients, path, credentials or catalogue data. The existing native Aède preset store owns complete portable DSP documents, including convolution, EQ, renderer settings and correction evidence. Native presets remain machine-wide; the associations are account-specific. Browser clients do not expose native output controls.

A precise physical endpoint must be selected to create an association; the system-default selector cannot stand in for a particular DAC. Before the first named profile is applied, the current global profile is saved as the default fallback. Switching from an associated output to an unbound output restores that saved default rather than carrying a headphone correction into speakers. The output ID, not its display name, identifies an association. This does not automatically change profiles when the OS silently reroutes an unbound system-default stream. Selecting the explicit device makes recall deterministic.

Changing DSP controls marks the selected profile Modified; recording the changes or saving a copy is explicit. A binding cannot be created from an unsaved draft. Changing profile on an already associated output updates its remembered profile after acknowledgement. Deleted/unavailable profiles, invalid local stores and persistence failures are visible refusals; unreadable stored bytes are retained. Deleting or editing a preset through the full library requires refreshing the output selector. Profile recall preserves the independent listening level.

## Playback boundary

The controller validates the full native document and destination inventory before changing playback. A playing PCM visit pauses before a changed mode/output, applies its profile, changes output and resumes only its own still-paused visit. Rejected changes attempt to restore the preceding owned policy/profile/output and retain the failure; a foreign Stop, account replacement or transport retires the pending operation and prevents resume/rollback over the new owner. DoP and strict integer profiles retain DSP intent without sending PCM processing to original-word output; changing into those modes stops the old visit and requires explicit playback. HQPlayer remains a distinct renderer, with local profiles applied only after its output has been retired.

## Shared device level

The Playback DSP workspace, under Quick settings, separately labels Volume du périphérique and explains that the endpoint level is shared with other applications. The existing Phémios listening slider remains process/software gain. The device slider shares the tone controls’ 8 px label/range gap and theme-accent readout; resetting DSP does not reset the endpoint level. The native `native_device_volume_v1` capability exposes the optional Aède endpoint API through a narrow versioned command, serialized by the existing native routing lock. Unsupported drivers show an explanation without a fictitious slider. DoP, strict integer output and HQPlayer disable this control; their dedicated transport rules are unchanged.

While the DSP workspace is mounted and the document visible, reads follow external changes every 750 ms. Slider requests coalesce unsent values, carry the observed exact endpoint ID and discard stale responses after account/output changes. No endpoint volume is saved or automatically restored by a profile, login or restart. Polling and system calls stay outside real-time callbacks. See [the SDK contract](https://github.com/craft-and-code/aede/blob/main/docs/design/shared-audio.md#explicit-endpoint-volume-control) for platform scope and physical qualification limits.

## WAV and FLAC convolution filters

Playback view → DSP → Filtre de convolution WAV ou FLAC imports a prepared FIR correction from a native file picker. It does not turn a raw microphone measurement into a correction. The shared Aède loader identifies content, retains one regular file handle, checks complete decoding and preserves coefficients, gain and leading silence. Mono/stereo WAV (including float) and native integer FLAC have the same 1 MiB encoded/65,536 coefficients per channel bounds. FLAC losslessly stores integer coefficients; it cannot preserve an arbitrary floating-point WAV IR without quantization. The importer does not perform that conversion or normalize the IR.

Convolution already adapts the filter to the admitted output clock under its existing tap limit. Importing a filter changes only the selected listening profile, never the source audio or FlacCompagnon evidence. Save the profile to retain and associate it. The native `native_flac_impulse_v1` capability identifies the updated picker/decoder. An installed older App still needs rebuilding by its owner to expose new native commands and FLAC selection; source validation does not update installed binaries.

## Verification

`Settings/ListeningProfiles` mounts production presenters and styles with memory-only fixtures. It covers profile saving/recall controls, device-level input, IR metadata, unavailable driver control and original-word disabled controls at normal/narrow sizes. Controller tests cover ownership, default fallback, stale responses, coalescing, disconnected output refusal and native playback ordering. They do not move the host's listening volume or establish physical DAC acceptance.
