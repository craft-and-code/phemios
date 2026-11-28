/* Related public-video document only. No account data, IPC, URL selection or executable payload. */
window.addEventListener("message", (event) => {
  if (
    event.source !== (window.opener ?? window.parent) ||
    event.data?.type !== "phemios-mtv-forward"
  )
    return;
  const frame = document.querySelector("iframe.mtv-frame");
  let message = event.data.message;
  if (typeof message === "string") {
    try {
      message = JSON.parse(message);
    } catch {
      return;
    }
  }
  if (!frame?.contentWindow || !message || typeof message !== "object") return;
  const native =
    ["phemios-mtv-load", "phemios-mtv-play", "phemios-mtv-pause"].includes(message.type) &&
    Array.isArray(message.ids) &&
    message.ids.length <= 50000 &&
    message.ids.every((id) => typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id)) &&
    typeof message.paused === "boolean" &&
    Number.isSafeInteger(message.intent) &&
    message.intent >= 0;
  const nativeMedia =
    (message.type === "phemios-mtv-volume" &&
      typeof message.value === "number" &&
      Number.isFinite(message.value) &&
      message.value >= 0 &&
      message.value <= 1) ||
    (message.type === "phemios-mtv-seek" &&
      /^[A-Za-z0-9_-]{11}$/.test(message.id) &&
      typeof message.position === "number" &&
      Number.isFinite(message.position) &&
      message.position >= 0 &&
      message.position <= 604800);
  const youtube =
    message.event === "command" &&
    Array.isArray(message.args) &&
    ((["playVideo", "pauseVideo"].includes(message.func) && message.args.length === 0) ||
      (message.func === "setVolume" &&
        message.args.length === 1 &&
        Number.isFinite(message.args[0]) &&
        message.args[0] >= 0 &&
        message.args[0] <= 100) ||
      (message.func === "seekTo" &&
        message.args.length === 2 &&
        Number.isFinite(message.args[0]) &&
        message.args[0] >= 0 &&
        message.args[0] <= 604800 &&
        message.args[1] === true));
  const subscribe =
    message.event === "command" &&
    message.func === "addEventListener" &&
    Array.isArray(message.args) &&
    message.args.length === 1 &&
    message.args[0] === "onStateChange";
  const listening = message.event === "listening" && message.id === "phemios-mtv";
  const capture =
    ["phemios-mtv-capture", "phemios-mtv-park"].includes(message.type) &&
    typeof message.token === "string" &&
    (message.token === "" || /^[a-f0-9]{32}$/.test(message.token));
  if (native || nativeMedia || youtube || subscribe || listening || capture)
    frame.contentWindow.postMessage(event.data.message, new URL(frame.src).origin);
});
