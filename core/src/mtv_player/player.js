/* Public-video-only frame. The remote API never enters the account WebView. */
let player,
  ready = false,
  paused = false,
  loading = false,
  pauseAcknowledged = false,
  intent = 0,
  ids = [],
  previous = "",
  failures = 0,
  retry,
  pendingBookmark;
let captureToken = "";
const capturedFrame = () => player?.getIframe?.();
const enableCapture = () => {
  const frame = capturedFrame();
  if (frame?.contentWindow)
    frame.contentWindow.postMessage(
      { type: "phemios-pcm-enable", token: captureToken },
      new URL(frame.src).origin,
    );
};
const unavailable = new Set();
const report = (type, detail) =>
  parent.postMessage({ type: `phemios-mtv-${type}`, detail, intent }, "*");
function checkpoint() {
  if (!ready || !previous) return;
  const position = player.getCurrentTime();
  if (Number.isFinite(position) && position >= 0 && position <= 604800)
    report("bookmark", { id: previous, position });
}
function restore(bookmark) {
  if (
    !bookmark ||
    !ids.includes(bookmark.id) ||
    typeof bookmark.position !== "number" ||
    !Number.isFinite(bookmark.position) ||
    bookmark.position < 0 ||
    bookmark.position > 604800
  )
    return false;
  previous = bookmark.id;
  loading = !paused;
  const video = { videoId: previous, startSeconds: bookmark.position };
  if (paused) player.cueVideoById(video);
  else player.loadVideoById(video);
  return true;
}
function next() {
  clearTimeout(retry);
  if (!ready || !player || !ids.length) return;
  const available = ids.filter((id) => !unavailable.has(id));
  if (!available.length) return report("error", 150);
  let index = Math.floor(Math.random() * available.length);
  if (available.length > 1 && available[index] === previous) index = (index + 1) % available.length;
  previous = available[index];
  loading = !paused;
  if (paused) player.cueVideoById(previous);
  else player.loadVideoById(previous);
}
window.addEventListener("message", (event) => {
  const frame = capturedFrame();
  if (
    frame?.contentWindow &&
    event.source === frame.contentWindow &&
    ["https://www.youtube.com", "https://www.youtube-nocookie.com"].includes(event.origin)
  ) {
    if (event.data?.type === "phemios-pcm-ready") enableCapture();
    else if (
      captureToken &&
      event.data?.token === captureToken &&
      event.data?.type === "phemios-pcm-parked"
    )
      report("pcm-parked", captureToken);
    else if (
      captureToken &&
      event.data?.token === captureToken &&
      event.data?.type === "phemios-pcm-resume-requested"
    )
      report("resume-requested");
    else if (
      captureToken &&
      event.data?.type === "phemios-pcm" &&
      event.data.packet?.token === captureToken
    )
      report("pcm", event.data.packet);
    else if (
      captureToken &&
      event.data?.type === "phemios-pcm-error" &&
      event.data.token === captureToken
    )
      report("pcm-error", captureToken);
    return;
  }
  if (event.source !== parent || !event.data || typeof event.data !== "object") return;
  if (Number.isSafeInteger(event.data.intent) && event.data.intent >= intent)
    intent = event.data.intent;
  if (event.data.type === "phemios-mtv-park" && event.data.token === captureToken && captureToken) {
    const frame = capturedFrame();
    frame?.contentWindow?.postMessage(
      { type: "phemios-pcm-park", token: captureToken },
      new URL(frame.src).origin,
    );
  } else if (
    event.data.type === "phemios-mtv-capture" &&
    typeof event.data.token === "string" &&
    (event.data.token === "" || /^[a-f0-9]{32}$/.test(event.data.token))
  ) {
    captureToken = event.data.token;
    enableCapture();
  } else if (event.data.type === "phemios-mtv-volume") {
    const value = event.data.value;
    if (ready && typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1)
      player.setVolume(value * 100);
  } else if (event.data.type === "phemios-mtv-seek") {
    const position = event.data.position;
    if (
      ready &&
      event.data.id === previous &&
      typeof position === "number" &&
      Number.isFinite(position) &&
      position >= 0 &&
      position <= 604800
    )
      player.seekTo(position, true);
  } else if (
    event.data.type === "phemios-mtv-load" &&
    Array.isArray(event.data.ids) &&
    event.data.ids.length <= 50000 &&
    event.data.ids.every((id) => typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id))
  ) {
    paused = event.data.paused === true;
    const incoming = [...new Set(event.data.ids)];
    if (ids.length === incoming.length && ids.every((id, index) => id === incoming[index])) return;
    clearTimeout(retry);
    ids = incoming;
    pauseAcknowledged = false;
    previous = "";
    failures = 0;
    pendingBookmark = event.data.bookmark;
    if (ready) {
      if (!restore(pendingBookmark)) next();
      pendingBookmark = undefined;
    }
  } else if (event.data.type === "phemios-mtv-play") {
    paused = false;
    pauseAcknowledged = false;
    if (unavailable.has(previous)) next();
    else player?.playVideo();
  } else if (event.data.type === "phemios-mtv-pause") {
    paused = true;
    pauseAcknowledged = false;
    clearTimeout(retry);
    if (!ready || ![1, 3].includes(player.getPlayerState())) {
      pauseAcknowledged = true;
      checkpoint();
      report("paused");
    }
    if (ready) player.pauseVideo();
  }
});
window.onYouTubeIframeAPIReady = () => {
  player = new YT.Player("player", {
    width: "100%",
    height: "100%",
    playerVars: { autoplay: 1, playsinline: 1, rel: 0, origin: location.origin },
    events: {
      onReady: () => {
        ready = true;
        // Delegate only the receiver features; YouTube owns discovery and its controls.
        const frame = player.getIframe();
        frame.allow += "; presentation; remote-playback";
        enableCapture();
        report("ready", 3);
        if (ids.length && !restore(pendingBookmark)) next();
        pendingBookmark = undefined;
      },
      onStateChange: (event) => {
        if (event.data === 0 && !paused && !loading) next();
        if (event.data === 5 && paused) {
          pauseAcknowledged = true;
          checkpoint();
          report("paused");
        }
        if (event.data === 2 && (paused || !loading)) {
          if (!paused && previous) report("pause-requested");
          if (paused) pauseAcknowledged = true;
          checkpoint();
          report("paused");
        }
        if (event.data === 3 && !paused) report("buffering");
        if (event.data === 1) {
          if (paused) {
            const requested = pauseAcknowledged;
            player.pauseVideo();
            if (requested) report("resume-requested");
            return;
          }
          loading = false;
          pauseAcknowledged = false;
          failures = 0;
          report("playing");
        }
      },
      onAutoplayBlocked: () => report("blocked"),
      onError: (event) => {
        if ([100, 101, 150].includes(event.data) && previous) {
          if (unavailable.has(previous)) return;
          unavailable.add(previous);
          if (++failures < 20 && ids.some((id) => !unavailable.has(id))) {
            report("skipping");
            if (!paused) retry = setTimeout(next, 0);
            return;
          }
        }
        report("error", event.data);
      },
    },
  });
};
