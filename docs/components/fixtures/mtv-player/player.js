let paused = true,
  seconds = 0,
  ids = "",
  clip = "",
  intent = 0;
const report = (type, detail = type === "ready" ? 3 : undefined) =>
  parent.postMessage({ type: "phemios-mtv-" + type, detail, intent }, location.origin);
const checkpoint = () => report("bookmark", { id: clip, position: seconds });
const update = () => {
  document.getElementById("state").textContent = paused ? "Pause" : "Lecture";
  document.querySelector("output").textContent = seconds.toFixed(2);
};
window.addEventListener("message", (event) => {
  if (event.source !== parent) return;
  const data = event.data;
  intent = data.intent ?? intent;
  if (data.type === "phemios-mtv-load") {
    document.body.dataset.loads = String(Number(document.body.dataset.loads ?? 0) + 1);
    const key = JSON.stringify(data.ids);
    if (key !== ids) {
      ids = key;
      clip = data.ids[0];
      seconds = 0;
      if (data.bookmark && data.ids.includes(data.bookmark.id)) {
        clip = data.bookmark.id;
        seconds = data.bookmark.position;
      }
    }
    document.body.dataset.initialPosition = String(seconds);
    paused = data.paused;
    if (paused) checkpoint();
    report(paused ? "paused" : "playing");
  }
  if (data.type === "phemios-mtv-pause") {
    paused = true;
    checkpoint();
    report("paused");
  }
  if (data.type === "phemios-mtv-play") {
    document.body.dataset.plays = String(Number(document.body.dataset.plays ?? 0) + 1);
    paused = false;
    report("playing");
  }
  if (data.type === "phemios-mtv-volume") document.body.dataset.volume = String(data.value);
  update();
});
document.getElementById("toggle").addEventListener("click", () => {
  // A provider video click must request admission before it can resume over another source.
  if (paused) report("resume-requested");
  else {
    paused = true;
    checkpoint();
    report("paused");
    report("pause-requested");
    update();
  }
});
setInterval(() => {
  if (!paused) seconds += 0.05;
  document.querySelector("output").textContent = seconds.toFixed(2);
}, 50);
report("ready");
