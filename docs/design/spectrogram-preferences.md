# Shared spectrogram drawing preferences

Preferences → Aède exposes plot width/height, Standard/Large dimensions, green/blue/amber/violet palettes and custom RGB accents. These options are retained in the existing account-synchronized `phemios.tools.v1` document; no new local-only settings file or DSP profile is created. Dimensions exclude the shared renderer margins. Each side is 64–8192 pixels and the plot has at most 16,777,216 pixels.

Explicit album spectrum jobs and whole-library generation plans capture the selected style before capability admission. `spectrogram_preferences_v1` forwards the same portable `drawing` object to Aède. Older engines can use defaults but explicitly refuse a nondefault request. Aède owns freshness, decoding, FFT and output publication; FlacCompagnon owns palette interpolation and PNG rendering. Changing a palette or dimensions makes the next explicitly styled generation stale without changing audio or saved measurements. Previously rendered images remain viewable before regeneration.

The preferences concern spectrogram rendering. Waveform binning, analysis thresholds, channel selection, FFT/hop/window/frequency-scale controls and true-peak overlays are separate future UI decisions; no duplicate analysis engine is introduced here.
