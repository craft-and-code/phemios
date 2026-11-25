/* Public-video-only frame. The remote API never enters the account WebView. */
let player,
  ready = false,
  ids = [],
  previous = "",
  failures = 0,
  retry;
const unavailable = new Set();
const report = (type, detail) => parent.postMessage({ type: `phemios-mtv-${type}`, detail }, "*");
function next() {
  clearTimeout(retry);
  if (!ready || !player || !ids.length) return;
  const available = ids.filter((id) => !unavailable.has(id));
  if (!available.length) return report("error", 150);
  let index = Math.floor(Math.random() * available.length);
  if (available.length > 1 && available[index] === previous) index = (index + 1) % available.length;
  previous = available[index];
  player.loadVideoById(previous);
}
window.addEventListener("message", (event) => {
  if (event.source !== parent || !event.data || typeof event.data !== "object") return;
  if (
    event.data.type === "phemios-mtv-load" &&
    Array.isArray(event.data.ids) &&
    event.data.ids.length <= 50000 &&
    event.data.ids.every((id) => typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id))
  ) {
    const incoming = [...new Set(event.data.ids)];
    if (ids.length === incoming.length && ids.every((id, index) => id === incoming[index])) return;
    clearTimeout(retry);
    ids = incoming;
    previous = "";
    failures = 0;
    next();
  } else if (event.data.type === "phemios-mtv-play") player?.playVideo();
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
        report("ready");
        if (ids.length) next();
      },
      onStateChange: (event) => {
        if (event.data === 0) next();
        if (event.data === 1) {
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
            retry = setTimeout(next, 350);
            return;
          }
        }
        report("error", event.data);
      },
    },
  });
};
