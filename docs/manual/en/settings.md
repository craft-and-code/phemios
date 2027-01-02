# Personalize and share

## Your own workspace

The gear opens Settings. Language selects French or English. Appearance adjusts colours and general cover size; export, import or reset a theme. Navigation hides, renames and reorders menus and separators. Custom names are not automatically translated.

In **Shortcuts**, **Search** focuses the main search field with **⌘ + F** on Mac or **Ctrl + F** on Windows and Linux. You can customize the binding. With Command or Control it also works from another input field outside a dialog. Settings are retained immediately or through the displayed Save action. A save error remains visible; it is not confirmation.

To stop seeing confirmations such as “Saved in your Aède account”, open **Messages** (the bell at the top right) and clear **Show confirmations on screen**. They remain in the history; errors still appear. This choice applies to every account on this device.

In Playback, Keep the screen active during playback makes a temporary system request. Pause and stop release it. Operating-system capabilities and policies can limit the behaviour; permanent lock settings are not changed.

In **Settings → Libraries**, **Featured albums in Artists** selects the covers shown in artist cards and lists. You can prioritize newer or older releases, recently added albums, ratings or favourites. In the editorial row, **Latest releases** puts the newest album on the right. **Random** picks a new selection when you open the view. **Least played recently** counts track plays in the latest 200 history entries from each library. Albums with unavailable history are ordered by release date.

## Artwork cache

In **Settings → Libraries → Image cache**, choose an **Artist**, then **Refresh artwork** to clear only that artist’s cached portraits, banners, backgrounds and logos on this device. Available artwork reloads from the library when next displayed, without restarting Phémios. Album covers, other artists and original files are retained. This action does not search the Internet.

**Clear images** remains a global disk-cache purge.

## Tag vocabulary

In **Tags**, use **Sort tags A to Z** for natural alphanumeric order: Tag 2 precedes Tag 10. Drag a row’s grip for a custom order; with the keyboard, select a row and use **Alt + Up/Down**. The first ten tags are offered directly when adding tags, alongside autocomplete. Choosing a tag preserves any unfinished text in the input.

To remove a suggestion, select its row and choose **Remove the selected tag from the vocabulary**. Existing annotations stay intact; explicitly entering and saving that tag restores it. Suggestion order and exclusions stay on this device, partitioned by account and library.

## Chromaprint fingerprints

In **Preferences → External services**, select the libraries and choose **Compute Chromaprint fingerprints** with an Aède administrator account. Progress shows processed files and failures for each library. Aède keeps existing fingerprints and requires `fpcalc` or FFmpeg with Chromaprint support on its host machine. The calculation sends no data to AcoustID.

## AcoustID identification

In **Settings → External sources**, save your **AcoustID user key**. Find your existing personal key in your [AcoustID account](https://acoustid.org/api-key). AcoustID requires it for lookups from January 1, 2027. Phémios stores it in its private local configuration and the bundled Aède engine supplies the application key. For a remote library, configure both keys on its Aède server.

When you request an identification, AcoustID receives the two keys, the fingerprint and the duration. The audio file stays on your machine.

## AcoustID contributions

You can give fingerprints to the public AcoustID database, which helps others identify rare editions. This is off by default. After an administrator turns on **Suggest tracks to send to AcoustID**, Phémios lists the tracks that have a current fingerprint and a confirmed MusicBrainz recording. Nothing is sent until you review the list, leave out what you want and confirm. A contribution contains the fingerprint, the duration and the MusicBrainz identifier; it becomes public and is linked to your AcoustID account. File names, tags, notes and listening history are never sent. A library on a remote server uses the keys of that server. The public service is free for non-commercial use.

## Tracks excluded from albums

The **Excluded tracks** tab lists unchecked album tracks in the selected library for the connected account. Check a track to include it again in its album playback and bulk additions. Links open its track or album page; results are paged by 50. **Refresh** reloads the account’s omissions.

Audio files and existing saved playlists remain unchanged. Older engines need an update and restart to provide this private search. The checkbox tooltip describes its available action: **Exclude** for an included track, **Include** for an excluded track.

## Several accounts, one catalogue

Sign in directly from **Home → Connect**, even when the local engine is stopped. Before sign-in, Home shows only a neutral account widget; personal widgets appear after authentication. Entering credentials starts Aède against the existing library. Settings are not required for sign-in.

Aède owns accounts, permissions and parental rules. Phémios exposes them in Settings. An administrator can restrict artists, radio, podcasts and listening budgets for a supervised account; administration and locking details belong to the [Aède manual](https://craft-and-code.github.io/aede/docs/en/server/accounts.html).

Folders and catalogue can be shared. Personal tags, ratings, favourites, history and collections stay private. Logout hides the previous account’s data; guest playback does not adopt its annotations.

## Back up your choices

Backup exports presentation preferences, menu order, shortcuts and this device’s saved podcasts/articles for the selected account. Import previews what will be restored.

This file is not a backup of audio or a complete Aède account export. Passwords, API keys and parental rules are excluded. Use [Aède](https://craft-and-code.github.io/aede/docs/en/cli/backup.html) for catalogue/server-data backups. Keep an independent backup of your music too.

## Where do downloaded files go?

Direct downloads arrive in your system’s **Downloads** folder: full biography/article text, podcast episodes, personal notes, M3Us, JSON reports and spectrum images. Phémios, Local or Server subfolders are not added. Existing filenames receive a suffix; previous files are preserved. Earlier downloads stay in their original location.

**CSV**, **themes** and **preference backups** still open a native save dialog so you can choose their destination. External-player copies retain the explicitly selected destination. Lyrics retrieved by Aède and private application/cache data keep their own storage.

## Optional native music effects

In DSP mode, enable true-peak protection and choose a ceiling (−1 dBTP by default), load a mono/stereo uncompressed WAV impulse response, or adjust headphone crossfeed. All are off by default. The fixed preventive gain reuses current FlacCompagnon analysis when available; unknown peaks retain a cautious reserve. Reduction and clipping diagnostics show what the processor actually did. Strong FIR correction can require substantial attenuation. Protection uses a further 0.5 dB internal reserve; it is not a hardware bit-perfect claim.

Restart playback to apply an advanced profile change. The WAV stays in the current native session, with no account synchronization or source-file modification. Its gain, leading silence and phase are intentional; adaptation to the device clock adds filtering delay and can refuse a response exceeding 65,536 coefficients per channel. Supported files are at most 1 MiB. Pause/stop retain their smooth transition; natural album joins retain the effect histories. Very short file chains and physical device continuity need separate acceptance. CD, HQPlayer, without-effects and DoP do not run these effects.

## ALAC compatibility

In Settings → Playback, the default-off ALAC compatibility option assumes the conventional Apple order for 3–8 channels only when the file declares no channel layout. It is independent of DSP and applies to the next opened title; already prepared titles keep their previous setting. Invalid or contradictory declared layouts remain errors. The choice belongs to the active account/source. Native library playback and an engine confirming the option are required; CD, DoP, HQPlayer and browser playback retain their own routes.

In Settings → Playback → PCM transitions, choose 0–100 ms for explicit transport ramps. The default stays 5 ms; zero disables smoothing. The next native PCM output opening captures the setting, independently of DSP, including Audio CD. Compatible natural track joins remain unchanged. DoP and HQPlayer use their separate routes.

## DSD listening rate

In Settings → Playback → DSD to PCM conversion, choose 88.2 kHz (default), 176.4 kHz or 352.8 kHz. Aède converts directly from the original DSD; the 30-kHz listening filter remains identical. A higher sample rate does not guarantee better sound. Phémios then adapts PCM to the clock supported by the output device.

The active account/source retains the choice for subsequently prepared tracks, independently of DSP. Higher profiles require engine confirmation; update an older engine or select 88.2 kHz. CD, DoP and HQPlayer routes remain separate. This playback setting does not change transfer recipes: Phémios conversions retain 88.2 kHz; the Aède CLI separately offers `--dsd-pcm-rate` for FLAC/WAV copies. Updating source does not rebuild an installed application.

Unreadable audio preferences retain their stored bytes and a visible error. The transient playback profile returns to defaults, including DSP, repeat, overlap and volume, rather than inheriting another account’s settings. Existing output profiles still follow their captured-setting lifetime.

## Parametric equalizer

Native library DSP offers 1–32 selectable bands, with six initially configured and master bypass off. Each band has a type, frequency, Q and gain where applicable. Increasing Q narrows a bell or notch. Reducing the band count retains the hidden settings and bypasses them. Reset explicitly restores the initial six neutral bands.

Controls take effect when the native output next opens; restart playback to apply a new profile. Active frequencies must fit below half the output sample rate. Positive corrections and transient reserves can reduce the applied gain; the final true-peak protector is a separate option. These listening controls never change files or source analyses and remain unavailable for without-effects, DoP, CDs and external output.

The Albums alphabet index appears in list/grid at 1000 albums by default. Change the threshold in Libraries (0 hides it). Click or scrub the letters; the current letter enlarges on touch.

Bass, Treble and Preamp show their value while dragging and update ongoing DSP playback through a short transition. Double-click resets to zero. The EQ curve uses Aède’s calculated response: move points or Q handles, and double-click the curve (or use Add band) to add a parametric point. Rotary controls present the same bands as dials. EQ drafts still require Apply to playback. Normalization, protection and output changes retain their reopening lifecycle.

In Playback, the disc icon opens Cover and details: large artwork, source format, output and credits. RMS/peak levels describe the first channel pair before local volume; unsupported routes explicitly show that no measurement is available. Device motion requires explicit activation and system permission.

Each parametric band offers removal; Reset equalizer restores six neutral bands without changing other DSP stages. Existing customized profiles keep their explicit band count, and edits remain drafts until applied.

The alphabet index occupies the existing left gutter, fills the visible height below the header and stays fixed while scrolling. It hides when height or gutter space is insufficient. Cover and details belongs to Playback’s vertical scene controls. Cover and the other scenes replace one another with controls held in the same position. Tilt follows the pointer throughout the App; an interaction authorizes orientation on browsers requiring activation. Reduced motion remains respected.

After restarting, the restored track shows its waveform and saved cursor in the playback bar when data becomes available. Playback waits for your Play action; waveform seeking remains disabled while the player is idle.

The alphabet threshold also applies to Boxsets, Compilations and Composers, using the complete library’s album count. Composer letters follow credited composer names. Playback artwork also changes size slightly with measured audio level; pause and reduced-motion preferences stop this effect.

The index follows reverse sorting (Z–A). Settings → Libraries has independent album and artist thresholds, defaulting to 1000 and 200. Zero hides the corresponding index. Artist posters keep their existing inner scrolling viewport.

The per-album profile panel and the playback profile summary are temporarily hidden pending centralized DSP profile management. Saved album bindings remain active in Aède; global DSP controls remain in Playback preferences.

## Sign-in and inactivity delay

On Home, the profile widget displays **Connect** while disconnected. **Switch account**, beside Local or Server, reopens the sign-in dialog. The **Sign out** icon retires the selected session; the former bottom sidebar button is removed.

Settings → Accounts lets you choose automatic sign-out after 5, 15, 30, 60 or 120 inactive minutes, or **Never**. The default is 30 minutes and applies to this device. Active playback prevents this sign-out; absolute server expiry and revocation remain authoritative.

For assistants, see the separate [MCP section](../../mcp/en/index.html).
