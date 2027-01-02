import { cp } from "node:fs/promises";
/** Preserve relative library links across source -> staging -> packaged runtime copies. */
export const copyDvdTree = (source, destination) =>
  cp(source, destination, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true });
/** Only DVD and transport-stream decoding/navigation, PCM and native video modules belong in this private reader. */
export function dvdPlugin(path) {
  const name = path.replaceAll("\\", "/").split("/").at(-1);
  const match = /^lib(.+)_plugin\.(?:dylib|so|dll)$/.exec(name ?? "");
  if (!match) return false;
  return (
    /^(?:dvdnav|dvdread|filesystem|cache_block|cache_read|prefetch|ps|ts|mpgv|es|avcodec|videotoolbox|lpcm|araw|mad|mpg123|amem|audio_format|float_mixer|integer_mixer|trivial_channel_mixer|simple_channel_mixer|samplerate|speex_resampler|ugly_resampler|scaletempo|spudec|vobsub|cvdsub|svcdsub|subsdec|dvbsub|blend|yuvp|freetype|swscale|postproc|deinterlace|chain|transform|yuv|grey_yuv|rv32|scale|cvpx|caopengllayer|console_logger|logger|dummy|idummy|ddummy|adummy|vdummy|xml|png|jpeg)$/.test(
      match[1],
    ) ||
    /^(?:packetizer_(?:a52|dts|mpegaudio|mpegvideo|copy|h264|hevc|vc1|mlp)|i420_|i422_|yuy2_|vout_|glconv_|glwin32|glx|egl|xcb_|direct3d|directdraw|opengl)/.test(
      match[1],
    )
  );
}
