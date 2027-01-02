# DVD runtime notices

Phémios controls the libVLC 3 C ABI; its core libraries are unmodified. The build applies the supplied `native/amem-f64.patch`, `native/lpcm-packing.patch` and `native/pcm-converter.patch` only to the corresponding VLC 3.0.24 plugins. The LPCM module retains GPL-2.0-or-later; amem and PCM conversion retain LGPL-2.1-or-later. All source notices are retained. Release-source SHA-256: `e7cab503d1d7d5849b89d2cf0e1ee60d0ef6d012407791b644b9cfc0cc225fdf`. Run `node scripts/prepare-dvd.mjs` to reconstruct them; see the design document for native compiler/SDK requirements. No Java runtime, JAR or Blu-ray disc-access plugin (libbluray, libaacs, libbdplus) is included in the prepared macOS runtime. Decrypted Blu-ray clips are ordinary transport streams: VLC's `ts` demuxer and its H.264, HEVC, VC-1 and TrueHD packetizers read them.

The macOS runtime is extracted from the official VideoLAN VLC 3.0.24 distribution, verified by the architecture-specific SHA-256 pinned in `scripts/prepare-dvd.mjs`. The libVLC/libvlccore libraries and decoder/navigation plugins retain their upstream licensing. See COPYING (GPL-2.0) and COPYING.LIB (LGPL-2.1); these texts accompany the packaged runtime. Plugins can have different licences from libVLC itself.

Upstream project: https://www.videolan.org/vlc/
Corresponding release source: https://download.videolan.org/vlc/3.0.24/vlc-3.0.24.tar.xz
Rust adapter: MPL-2.0, as declared by the Phémios workspace.

Windows/Linux preparation copies the matching installed VLC 3.0.24 runtime/plugins without modifying that installation, and compiles the same three private plugins. No native engine is downloaded during ordinary navigation or playback. Runtime distribution/signing remains distinct from software playback checks.
