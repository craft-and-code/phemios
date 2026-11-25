import { onMount, onCleanup } from "solid-js";
import type { createAlbumVideoPlayback } from "../library/album-video-playback";
/** Copy the existing decoder's picture; the TV never owns transport or plays another audio stream. */
export function PlaybackVideoMirror(props: {
  player: ReturnType<typeof createAlbumVideoPlayback>;
}) {
  let canvas!: HTMLCanvasElement;
  onMount(() => {
    const context = canvas.getContext("2d");
    const paint = () => {
      const video = props.player.element();
      if (!video || video.readyState < 2 || !video.videoWidth) {
        context?.clearRect(0, 0, canvas.width, canvas.height);
        return;
      }
      const scale = Math.min(1, 1920 / video.videoWidth);
      const width = Math.round(video.videoWidth * scale),
        height = Math.round(video.videoHeight * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      try {
        context?.drawImage(video, 0, 0, width, height);
      } catch {
        /* A source replacement can retire a decoded frame before the next tick. */
      }
    };
    const clock = window.setInterval(paint, 1000 / 30);
    paint();
    onCleanup(() => window.clearInterval(clock));
  });
  return (
    <canvas
      class="playback-tv-video"
      ref={(element) => {
        canvas = element;
      }}
    />
  );
}
