# Personal album DSP

Playback now centralizes DSP under the rotary-control icon in its fixed left column. It replaces the visual presentation without overlaying it, remains available with a stopped/empty queue, and preserves fullscreen and queue controls. Quick tone/normalization, common presets, the complete EQ/AutoEq/effects/room/channel editor, native WAV convolution, raw JSON and observed DSP feedback reuse the existing Aède profile services. Preferences links to this workspace instead of maintaining a second editor. Quick tone changes are live; the complete editor retains explicit drafts and application. Processing routes that bypass DSP remain protected and require explicit user activation.

The current album's private correction is edited in this workspace, rather than Album or Track pages. It performs an exact owner-scoped annotation read before editing, binds writes to the confirmed revision and refetches after its own writes. The shared album-only editor and preset operations persist EQ/gain only; no second codec or DSP policy is introduced.

The typed host captures album/login/revision across native awaits and sends a revision-bound annotation patch. Account or album changes retire pending results. Auditors cannot edit. No source/tag/analysis is modified; a remote account never reads another owner's correction. Saving affects subsequent track preparation, not already submitted PCM.

DSP native playback opts into client album delivery using the login capability, without additional per-track discovery. Only an active correction permits an upgraded unclipped format; the shared SDK validates the source and prepares its fixed-width bus. The source processor retains unchanged IIR state across compatible joins, then global/headphone effects and protection run normally. Crossfade voices keep separate source corrections. A source without a binding clears it. Legacy fixed-rate delivery asks Aède to render the correction; it is never also applied locally. No-effects/integer/DoP routes do not request album DSP. An older engine keeps its previous transport.

FlacCompagnon has no authenticated catalogue binding; this integration does not inject personal corrections into its analysis or global preview profile. All EQ math and documents stay in Aède; Phémios only adapts the shared editor, annotation API and negotiated format.

## Saved correction indicators and central controls

An album with an account-owned `album_dsp` annotation shows the shared DSP icon and a saved-EQ badge below its title. The link opens Playback's DSP workspace for that exact edition without starting playback. Playback's persistent DSP scene control marks a saved correction on the current edition; its tooltip distinguishes a bypassed policy. Saved intent never asserts that an already-prepared audio occurrence has applied a later edit. Only EQ and gain belong to the album correction; output policy, convolution paths and device routing remain session/global settings.
