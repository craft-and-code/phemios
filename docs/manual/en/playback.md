# Listen and build a session

The footer stays available while browsing. Its cover opens the album, its title opens the track and its artist name opens the artist. It can start the queue built in Playlists or a compatible visible selection.

By default, DSP mode requests album loudness normalization; bass and treble stay neutral. The neutral default does not deliberately color the sound. With no usable normalization gain/measurement, or only a small correction, it may sound indistinguishable from Without DSP. Changing output mode preserves the queue and resume position, using a controlled output reopen and transport ramp when needed. Entering DSP prepares a neutral live-ready filter stage before any audio is queued. Crossfade is used only in DSP mode with a duration above zero.

## Restore a listening session

The queue is saved locally for the same account and visibility policy. After reconnecting, its order, current track and position return without starting audio. Click Play in the footer to resume. Clearing the queue also clears this bookmark. CD and HQPlayer queues are outside this first saved-resume version.

Normal close waits for pause and saves the confirmed position. A force-close or crash can retain only the last completed checkpoint. Resume requires a compatible native application; an older App asks for an update rather than restarting at the beginning.

## Equalization and shared presets

In Playback, select the rotary **DSP settings** icon at the top of the left-hand scene column. The equalizer is directly available under **Equalization and advanced processing**. The current profile loads on opening; **Load current profile** reads it again. Select DSP mode to enable these controls. In **Graphic 10**, **Graphic 15** and **Graphic 31**, **Equalizer display** lets you adjust the same fixed frequencies on the **Curve** or with **Sliders**. The curve is shown initially. **Parametric** shows the curve with 1–32 bands, six initially. Channels are linked by default; unlink them to edit left/right independently. Switching modes or linking again retains the inactive settings. Manual EQ edits apply automatically after validation, with a prepared filter transition. Graphic/rotary/pointer controls update while moving; numeric fields commit their change on change/blur. Imports and pending advanced drafts still require Apply. Album corrections retain explicit saving for subsequently prepared tracks. Queued PCM adds audible response latency.

If the native client does not yet support live editing, Apply stays available and a message requests its update. Reloading the interface alone does not update that native component.

The curves show the individual filters and combined left/right responses computed by Aède. Display rate selects a theoretical PCM clock, not a hardware reading; playback checks the real output clock again. The plot displays ±24 dB. Active filters above Nyquist are refused. On a bell filter, moving a handle vertically boosts or cuts its band. The preamp and volume change the overall level. When true-peak protection is enabled, it reduces gain if the filtered signal exceeds its ceiling.

DSP presets belong to Aède's common local-user library, also used by the CLI and FlacCompagnon. Saving a preset does not automatically apply it to another running player. Complete profiles retain graphic and parametric settings, independent channels and inline convolution data.

In graphic mode, double-click a slider to reset its frequency to 0 dB.

To hear live adjustments sooner, open **Playback and normalization** below the equalizer and choose **Use shortest reserve**. Apply the profile and restart playback to use the new setting. The current engine offers 100 ms. The 500 ms default better tolerates delayed processing. The device and selected processing add their own delay.

### Local AutoEq import and curve points

Open Import AutoEq parametric text, select a UTF-8 file or paste its contents, and optionally enter the headphone/model, measurement source, target, URL and data version. Preview replaces the selected channel's parametric filters and global preamp in the draft. The preamp is shown separately from the EQ-only curves. A loaded convolution requires explicit combination consent. Apply separately to change playback intent. Invalid/unsupported files preserve the previous valid draft; there is no automatic data download. A failed file read blocks import of previous input until you edit the text or successfully select a new file. Automatic filenames follow new selections; personal correction names remain.

Points control filter frequency and gain; graphic frequencies stay fixed. Arrow keys adjust frequency/gain, Shift refines the step and Alt+Up/Down adjusts parametric Q. A purely vertical drag preserves frequency, including points outside the displayed range. Keyboard frequency steps follow parameter bounds; invalid active Nyquist transitions are refused. Escape or a cancelled pointer gesture restores the prior draft. The imported baseline/attribution survives presets and edits; the shared core marks modified controls. A correction prepared from external measurements is not a measurement of your particular device.

### Search and download AutoEq profiles

In the same section, expand **Search AutoEq profiles**. Enter a model name (spacing/punctuation variants such as HD650/HD 650 are accepted), then Search. A first search downloads the reviewed pinned index; subsequent searches use the shared local cache. Refresh catalogue explicitly refetches that same data revision. Search terms stay local, and album navigation/playback contacts no catalogue service.

Select the exact measurement variant, then Download and preview correction. Only the chosen public parametric file is fetched; cached selections need no connection. A loaded convolution requires explicit combination consent. Inspect the curves, global preamp and retained source/revision before Apply to playback. Neither searching nor downloading applies a correction or saves over a named preset. Unsupported controls and network/cache failures retain the previous draft; a failed search does not prevent applying an otherwise valid draft.

## Sound effects

In the desktop **Playback** view, click the headphones at the top right. If DSP is off, select **Enable DSP mode**. Choose **Vinyl** for surface noise and crackle or **FM radio** for static and changing reception.

Adjust **Intensity** during playback. At 0% the effect is silent. Choose **None** to turn it off and keep the level for later. Phémios remembers both settings on this device. The effect follows volume and pause controls.

Phémios raises the effect during dense passages and eases it back when the music gets quieter. Vinyl crackles occasionally gather in clusters, like worn patches on a record. In FM mode, stretches of clear reception alternate with bursts of static. Their timing, duration and loudness vary, and some include a whistle. The effect continues to evolve across tracks.

These effects apply to library tracks played through local DSP. Source files stay intact. Physical CDs, integer PCM, DoP, HQPlayer and network players receiving the original file use separate output paths.

## Gapless playback

In the desktop App, library queues preload the next track and retain a continuous audio output on compatible formats and outputs. Tracks can follow one another without added silence, including in Without DSP mode. Gapless playback does not mix two tracks: crossfade is a separate setting.

Silence already present in a file remains audible. Continuity also depends on formats, file availability and the selected output; this support does not automatically extend to DSD over DoP, browser playback, audio CDs, HQPlayer or every network device.

## Essential controls

Play/pause, previous, next and Stop control the active source. Space starts or pauses audio outside editing fields, dialogs and focused interactive controls. On a focused button or link, Space retains that control’s own action. Click the speaker to mute or unmute; volume remains adjustable before playback and its level is retained.

Click the waveform to seek. A pointer line marks the target. Click duration to switch between total and remaining time. Live radio has no recorded-track seeking.

## Output and processing

Audio settings selects a recognized output device. An explicitly selected device is retained across transport changes when the destination route advertises the exact same hardware identity. Multi-output interfaces can carry stereo on the first pair while other outputs remain silent. Without DSP and DSP are distinct policies; bit-perfect availability depends on transport and hardware. Selecting a label cannot make a remote PCM stream bit-perfect.

Open the potentiometer icon on the desktop Playback page for normalization, bass, treble and preamplification. These controls apply to catalogue playback in DSP mode. Bass and treble affect their frequency ranges. The preamp adjusts the whole signal. When enabled, true-peak protection responds to the resulting peaks. The final integer output uses TPDF dither only for samples needing reduced precision; float output and exactly representable samples remain unchanged.

Crossfade is configured in DSP mode. Mixing two tracks necessarily transforms their signal. Engine processing and output limitations belong to [Aède](https://craft-and-code.github.io/aede/docs/en/dsp/start.html). HQPlayer needs a separate installation and access to the files; Phémios does not include HQPlayer.

The footer offers **Off**, **Per track** and **Per album** below the selected **DSP** mode. The potentiometer panel uses the same preference. **Configure HQPlayer** opens Preferences so you can connect before choosing that output.

**Integer PCM · exclusive USB DAC** sends integer samples from supported mono/stereo FLAC and PCM WAV at their original rate and precision. The current implementation reserves a compatible USB output on macOS, with a single dedicated output stream and no audio input. Duplex interfaces with a wider output stream are not yet supported by this integer transport; use DSP or Without DSP. It uses no DSP, normalization or software volume. Explicitly choose a DAC from the output list; Play remains unavailable until an integer output is selected. Built-in speakers and Bluetooth retain Without DSP and DSP modes. Mode selection does not qualify hardware.

## DSD playback without PCM conversion

In an updated desktop App, select **DSD over DoP · compatible DAC required**, refresh outputs, then explicitly choose your DAC. Aède must also be updated and restarted. This choice belongs to the current Phémios process; it does not synchronize to a browser or another machine.

This route carries the original bits of uncompressed mono/stereo DSD64/128/256/512 DSF/DFF files. The DAC must recognize DoP and accept a 176,400, 352,800, 705,600 or 1,411,200 Hz carrier. The footer distinguishes the DSD source clock from this carrier. Adjust volume at the DAC; Mute sends framed DSD silence. DSP, normalization and crossfade remain unavailable. Other formats, levels or channel counts are refused, with no automatic PCM fallback.

**Without DSP** and **DSP** retain PCM listening. Browser playback, CDs/CUE images, radios and podcasts do not use the DoP output. A DSD queue opens an output per track; uninterrupted transitions are not qualified on this route. Driver and hardware compatibility require verification on each system; selecting the mode does not certify the DAC.

## Retrieve lyrics

Recognized lyrics already in metadata or companion files are displayed when available. Otherwise, request retrieval explicitly; this does not start playback.

- **One track**: use its lyrics icon with an arrow. Its tooltip identifies LRCLIB and states that no API key is required. This action requires an administrator account for that source.
- **An album or queue**: use the batch lyrics action near the Tracks controls or in the queue drawer. Track indicators update as work progresses; the batch action becomes unavailable when everything is already present.
- **The whole library**: open **Settings → Aède**, select the source when needed and choose **Lyrics**. You can also select **Lyrics** during [enrichment](artists.md#retrieve-images-and-biographies).

LRCLIB needs no API key. Track metadata is used for matching; no match does not mean your audio file is faulty. Aède retains acquired words, including companion `.lrc` files, without rewriting track tags. Results can be timed or untimed; only timed lyrics follow playback automatically. Retrieval and retention rules belong to the [Aède manual](https://craft-and-code.github.io/aede/docs/en/index.html).

When the catalogue has no track duration, Aède reads it from the audio file and falls back to MusicBrainz for the exact edition or recording if its identifier is known. When LRCLIB offers several compatible synchronized versions, Phémios lets you compare their edition, duration and first line time. If the track duration is still unknown, even one version requires confirmation. After a batch download, open the chooser from the track or the playback queue.

## Lyrics and Playback view

The Playback icon opens visuals; starting a track does not automatically change your page. Choose an effect and click it again to disable it. The frequency control cycles bar styles and hiding. Ordinary lyrics can be shown or hidden; floating lyrics have their own presentation.

Synchronized lyrics follow supplied timestamps. Untimed text uses manual navigation arrows. Queue icons indicate availability and allow explicit retrieval. Batch retrieval continues after closing the drawer; Stop cancels subsequent submissions.

## Network players

In **Output and playback mode → Network players**, use the shared selector: OpenHome, Cast, SlimProto, then UPnP. An administrator account and an updated Aède engine are required. Enter the private IPv4 address of the machine running Aède when the connection cannot supply it, then discover players. Prepare 1–64 tracks from the same library and choose **Play on network player**. The embedded or remote Aède engine sends original files directly.

For **Cast**, inspect the certificate, verify its fingerprint on your trusted network, then explicitly confirm it. Trust is not saved permanently. **OpenHome and Cast** require explicit permission before replacing existing playback or a playlist.

For **SlimProto**, open **Add a SlimProto player**, enter the player's IPv4 address and add it to the same selector. After starting, connect Squeezelite to the indicated server, for example `squeezelite -s AEDE_ADDRESS:3483`. The connection window is one minute; a player attached to another server requires deliberate reconfiguration. Its volume is preserved and may initially be muted.

**Stop network player** requests shutdown and reports missing confirmation. These profiles are experimental: footer controls remain local and do not control the remote player's volume, crossfade or DSP. File transfers never imply listening history. Losing the session or heartbeat requests shutdown but cannot guarantee the device discarded buffered audio. [Profile details in Aède](https://craft-and-code.github.io/aede/).

Speex playback currently preserves coded frame padding rather than trimming the original encoder delay and tail; it is not qualified for sample-exact gapless joins.

The Audio CD section reads the CD-DA layer: stereo PCM16 at 44.1 kHz. It does not read the physical SACD/DSD layer. A hybrid disc can expose its separate CD layer when the drive supports it. SACD ISO files use the library route, including separate catalogue tracks and original DFF downloads with a compatible Aède engine.

## Advanced crossfeed, convolution and DSP feedback

In Playback → DSP settings → **Equalization and advanced processing**, open **Crossfeed, convolution and protection**, then **Advanced headphone crossfeed**. Crossfeed offers cutoff, opposite-channel attenuation, linked/manual direct compensation and light/reference/strong recipes. Smaller opposite-channel attenuation gives stronger crossfeed; selecting a recipe sets wet strength to one. Zero strength is an exact bypass. Aède validates all controls at the selected preview clock.

A loaded IR shows original/prepared rate and length, retained silence, rate-adaptation delay, an extrema envelope and the actual prepared frequency response. The native WAV picker and portable complete-profile import remain available. Removing the IR in the advanced editor edits only its draft. Protection exposes ceiling, verification reserve and limiter latency. The displayed filter bound is deliberately conservative and may require attenuation. Apply admits compatible EQ/FIR/crossfeed changes through prepared live transitions. Normalization, limiter policy and output settings require stopping and reopening playback. Unedited controls retain current intent; the editor does not restore older tone values from its baseline.

During PCM playback the common observer shows generated input/output RMS, accumulated sample/true peaks, applied local source gain/volume, preventive attenuation, limiter reduction and software quantum/tail/latency counters. RMS uses a 100 ms exponential window. Generated samples may lead listening by the queue depth; device/DAC latency is not measured. One source gain is omitted during mixed voices. Pause, transport/account/track replacement and original-bit output retire the displayed observer. Source analysis reports remain unchanged.

## Shared renderer controls and integrity

The profile editor exposes the current Aède target LUFS, output rate, resampling quality and 100–4000 ms buffer. Defaults remain −18 LUFS, automatic clock, standard quality and 500 ms capacity. Output settings take effect on reopening. A larger buffer tolerates more worker jitter and adds startup and live-control latency. An unsupported requested clock fails explicitly. Recoverable driver Xruns no longer permanently stop the decoder.

The shared evidence panel separates decoded source structure/CRC/original PCM MD5, received f64le SHA-256 before local DSP, and queue/driver underrun counters. Complete matching epoch/frame coverage is required for transport verification. Seek discards the preceding epoch. Older engines without the optional checksum remain unverified; a custom loudness target or extended buffer requires explicit engine confirmation. The source owner resolves normalization before peak capping; the client does not undo a previous cap or normalize twice. Missing source loudness keeps the existing unchanged-level fallback. No scope certifies the DAC; the negotiated hardware representation can reduce PCM precision at final output.

Crossfeed is intended for headphone listening and remains off by default. Plugging in headphones does not enable it. Load the current profile, open the crossfeed section, choose Light/Reference/Strong or custom controls, apply and reopen playback.

In **Cover and details**, the edition year opens albums from that year and labels open their catalogue page. Artwork and meters fit the available stage after leaving fullscreen. Rotation follows the pointer immediately; the subtle audio zoom remains smoothed.

In a Track detail page, unmodified Left/Right opens the previous/next track in its album without changing playback. These keys do not take over text fields, focused controls or dialogs; the first/last track does not wrap.

### Album loudness measurement before playback

Preferences → Playback includes “Measure missing album loudness before playback”, off by default and synchronized with the account. DSP album normalization reuses current FlacCompagnon measurements, album tags and the Aède cache. Without current evidence, the decoded level stays unchanged and no new complete measurement delays startup. Enabling this option permits Aède to measure the whole album first when needed. It applies to subsequent preparations, not original-integer PCM, DoP, HQPlayer or local CDs. Source checks and device opening remain necessary. Older servers without complete reuse retain their available playback route without implicitly enabling measurement. Explicitly enabling measurement on an unsupported server produces a clear refusal.

## Preferred album edition

When Aède knows multiple local editions in the same explicit release group, Album offers Default playback edition. This account-owned choice does not change current playback and applies to subsequent implicit whole-album launches. Displayed edition — no preference resets the choice. Exact tracks/discs, retained queues, collections, M3Us and copies keep their explicit editions. Older engines/Apps do not expose this new contract.

## Share a listening session

Share prepares a PNG card and title/artist/album text. Download image saves it under Downloads with an available name. X opens a prefilled message; Facebook and TikTok copy the text and open the browser, where you attach the card and publish yourself. Preferences → Social networks opens browser account pages: Phémios stores no password and never publishes automatically.

In DSP settings, Reset global settings restores the default profile and crossfade, preserving saved album corrections. The DSP dot marks a saved album correction.

External players can copy companion covers, booklets and reports with the dedicated option; the preview lists these before copying. iPod retains its separate music synchronization. The folder action reveals a destination in the system file manager. Preferences → Aède asks for Album, Artist or both before M3U generation; files are written inside the selected Aède library, including remote-server folders. Existing M3Us in other folders are retained.

## DVD video

In **CD, DVD and Blu-ray**, choose **DVD video**, then **Play a DVD**, **Open an ISO** or **Open VIDEO_TS**. A single mounted DVD is selected directly; otherwise choose its volume in the system picker. Interactive menus appear in a Phémios video window. View/footer controls choose title, chapter, audio and subtitles. Click the video menu or use the direction/Activate buttons.

Java is not required. The DVD runtime is prepared with macOS builds; Windows/Linux build preparation requires matching VLC 3.0.24 libraries/plugins and a C compiler, and Linux an X11/XWayland window. Some disc protections can prevent playback.

DVD audio retains the decoded source rate, precision and speaker layout through PCM64 and the shared 64-bit DSP. The view displays the actual rate/channel count. An endpoint that cannot retain them is refused. CD audio also shares this DSP at its native stereo 16-bit/44.1 kHz format; unmeasured track/album normalization is unavailable. Final device conversion follows the selected endpoint format. It does not support bit-perfect or DoP mode; these remain available for compatible original sources. Starting another source pauses the DVD. Closing the video window stops playback.

## Blu-ray video

In **CD, DVD and Blu-ray**, choose **Blu-ray**, then **Open a Blu-ray folder**. Select the folder of an already decrypted disc: the one that contains `BDMV`. For an ISO image, mount it first and choose the folder inside. The longest programme opens in a Phémios video window; the view and the footer choose another programme, a chapter, the audio track and the subtitles. The disc is not added to the library and is never changed.

Phémios does not decrypt discs and does not show disc menus. A programme made of several files can pause for about half a second between two of them.
