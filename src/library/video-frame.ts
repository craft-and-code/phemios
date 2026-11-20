/** Keep a display-only copy of a decoded frame, including from an opaque native media grant. */
export function captureVideoFrame(
  video: HTMLVideoElement,
  previous?: HTMLCanvasElement,
  maxEdge = 1280,
) {
  if (video.readyState < video.HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight) return;
  const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
  const width = Math.max(1, Math.round(video.videoWidth * scale));
  const height = Math.max(1, Math.round(video.videoHeight * scale));
  const canvas = previous ?? document.createElement("canvas");
  // Resizing clears the backing store. A transparent decoder surface should composite
  // over the last presented picture instead of erasing it at the transition to Pause.
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return;
  try {
    // Cross-origin frames can be displayed. Reading pixels or encoding them would require CORS.
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    // A seek or source retirement can invalidate the decoded frame.
    return;
  }
}

/** WebKit may decode frames while its native inline layer stays black. Paint the same decoder
 * into a persistent surface, suspending work offscreen and retaining the last frame at Pause. */
export function presentVideoFrames(video: HTMLVideoElement, canvas: HTMLCanvasElement) {
  let animation = 0,
    callback: number | undefined,
    visible = false;
  let maxEdge = 1280;
  let lastMediaTime = -1,
    lastPaint = -Infinity,
    lastDecoded = -Infinity;
  const paint = (now: number, force = false) => {
    if (!visible || video.seeking || (!force && video.currentTime === lastMediaTime)) return;
    if (captureVideoFrame(video, canvas, maxEdge)) {
      lastMediaTime = video.currentTime;
      lastPaint = now;
      canvas.style.visibility = "visible";
    }
  };
  const tick = (now: number) => {
    animation = 0;
    if (!visible || video.paused || video.ended) return;
    // Some WebKit versions advance currentTime but suppress decoded-frame callbacks on a covered video.
    if (now - lastDecoded > 100 && now - lastPaint >= 1000 / 30 - 1) paint(now);
    animation = requestAnimationFrame(tick);
  };
  const nextFrame = (now: number) => {
    callback = undefined;
    if (!visible || video.paused || video.ended) return;
    lastDecoded = now;
    paint(now, true);
    callback = video.requestVideoFrameCallback(nextFrame);
  };
  const cancel = () => {
    cancelAnimationFrame(animation);
    if (callback !== undefined) video.cancelVideoFrameCallback(callback);
    callback = undefined;
  };
  const refresh = () => {
    cancel();
    paint(performance.now(), true);
    if (visible && !video.paused && !video.ended) {
      if (video.requestVideoFrameCallback) callback = video.requestVideoFrameCallback(nextFrame);
      animation = requestAnimationFrame(tick);
    }
  };
  const onTime = () => {
    if (!video.paused && performance.now() - lastPaint > 100) paint(performance.now());
  };
  const observer = new IntersectionObserver(([entry]) => {
    visible = !!entry?.isIntersecting;
    refresh();
  });
  const size = new ResizeObserver(([entry]) => {
    if (!entry) return;
    const { width, height } = entry.contentRect;
    if (width > 0 && height > 0) {
      maxEdge = Math.ceil(Math.max(width, height) * window.devicePixelRatio);
      paint(performance.now(), true);
    }
  });
  size.observe(canvas);
  observer.observe(video);
  video.addEventListener("timeupdate", onTime);
  const events = ["loadeddata", "playing", "pause", "seeked", "ended"];
  for (const event of events) video.addEventListener(event, refresh);
  return () => {
    size.disconnect();
    observer.disconnect();
    video.removeEventListener("timeupdate", onTime);
    cancel();
    for (const event of events) video.removeEventListener(event, refresh);
  };
}
