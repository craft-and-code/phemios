/* Related public-video document only. No account data, IPC, URL selection or executable payload. */
window.addEventListener("message", (event) => {
  if (
    event.source !== (window.opener ?? window.parent) ||
    event.data?.type !== "phemios-mtv-forward"
  )
    return;
  const frame = document.querySelector("iframe.mtv-frame"),
    message = event.data.message;
  if (!frame?.contentWindow || !message || typeof message !== "object") return;
  const native =
    ["phemios-mtv-load", "phemios-mtv-play", "phemios-mtv-pause"].includes(message.type) &&
    Array.isArray(message.ids) &&
    message.ids.length <= 50000 &&
    message.ids.every((id) => typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id)) &&
    typeof message.paused === "boolean" &&
    Number.isSafeInteger(message.intent) &&
    message.intent >= 0;
  const youtube =
    message.event === "command" &&
    ["playVideo", "pauseVideo"].includes(message.func) &&
    Array.isArray(message.args) &&
    message.args.length === 0;
  const subscribe =
    message.event === "command" &&
    message.func === "addEventListener" &&
    Array.isArray(message.args) &&
    message.args.length === 1 &&
    message.args[0] === "onStateChange";
  const listening = message.event === "listening" && message.id === "phemios-mtv";
  if (native || youtube || subscribe || listening)
    frame.contentWindow.postMessage(message, new URL(frame.src).origin);
});
