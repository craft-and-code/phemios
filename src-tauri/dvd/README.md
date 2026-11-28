# Generated DVD runtime

The macOS development/build preparation populates this directory with the hash-verified libVLC runtime, excluding Java/JARs and the Blu-ray plugin. Generated binaries are ignored by Git. Preparation builds the versioned native-clock PCM64/LPCM plugins from hash-verified VLC 3.0.24 source and includes both source patches with the licences. Windows/Linux preparation copies a matching installed runtime without changing it. See `docs/design/dvd-playback.md` for support and validation limits.
