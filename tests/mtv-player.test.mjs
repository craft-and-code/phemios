import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
const script = readFileSync(new URL("../core/src/mtv_player/player.js", import.meta.url), "utf8");
function player(ready = true) {
  const parent = {},
    loads = [],
    reports = [],
    commands = [],
    payloads = [],
    delays = [],
    timers = new Map(),
    frame = {
      allow: "autoplay; fullscreen",
      src: "https://www.youtube.com/embed/example",
      contentWindow: { postMessage() {} },
    };
  let receive,
    events,
    timer = 0;
  parent.postMessage = (message) => {
    payloads.push(message);
    reports.push(message.type);
  };
  const window = {
    addEventListener: (_type, callback) => {
      receive = callback;
    },
  };
  const context = {
    window,
    URL,
    parent,
    location: { origin: "http://127.0.0.1:12345" },
    setTimeout: (callback, delay) => {
      delays.push(delay);
      timers.set(++timer, callback);
      return timer;
    },
    clearTimeout: (key) => timers.delete(key),
    YT: {
      Player: class {
        constructor(_id, options) {
          events = options.events;
        }
        getIframe() {
          return frame;
        }
        pauseVideo() {
          commands.push("pause");
          events.onStateChange({ data: 2 });
        }
        playVideo() {
          commands.push("play");
          events.onStateChange({ data: 1 });
        }
        setVolume(value) {
          commands.push(`volume:${value}`);
        }
        seekTo(position) {
          commands.push(`seek:${position}`);
        }
        getCurrentTime() {
          return 42.25;
        }
        getPlayerState() {
          return 1;
        }
        cueVideoById(id) {
          commands.push("cue:" + id);
          events.onStateChange({ data: 5 });
        }
        loadVideoById(id) {
          loads.push(id);
        }
      },
    },
  };
  runInNewContext(script, context);
  window.onYouTubeIframeAPIReady();
  if (ready) events.onReady();
  return {
    ready: () => events.onReady(),
    frame,
    commands,
    send: (type, source = parent) => receive({ source, data: { type: `phemios-mtv-${type}` } }),
    media: (data, source = parent, origin = "") => receive({ source, data, origin }),
    loads,
    reports,
    payloads,
    delays,
    events,
    load: (ids, source = parent, paused = false, bookmark) =>
      receive({ source, data: { type: "phemios-mtv-load", ids, paused, bookmark } }),
    tick: () => {
      const callbacks = [...timers.values()];
      timers.clear();
      callbacks.forEach((callback) => callback());
    },
  };
}
test("only the direct parent can load validated public clip IDs", () => {
  const view = player();
  view.load(["M7lc1UVf-VE"], {});
  view.load(["bad-id"]);
  assert.equal(view.loads.length, 0);
  view.load(["M7lc1UVf-VE"]);
  assert.deepEqual(view.loads, ["M7lc1UVf-VE"]);
});
test("unavailable clips advance in-app without repeating failed IDs or retrying past exhaustion", () => {
  const view = player(),
    ids = ["M7lc1UVf-VE", "z5rRZdiu1UE"];
  view.load(ids);
  const first = view.loads[0];
  view.events.onError({ data: 150 });
  view.tick();
  assert.equal(view.loads.length, 2);
  assert.notEqual(view.loads[1], first);
  view.events.onError({ data: 100 });
  view.tick();
  assert.equal(view.loads.length, 2);
  assert.equal(view.reports.at(-1), "phemios-mtv-error");
});
test("changing programme retires a pending skip and successful playback restores continuous advancement", () => {
  const view = player();
  view.load(["M7lc1UVf-VE", "z5rRZdiu1UE"]);
  view.events.onError({ data: 101 });
  view.load(["dQw4w9WgXcQ"]);
  view.tick();
  assert.equal(view.loads.length, 2);
  assert.equal(view.loads.at(-1), "dQw4w9WgXcQ");
  view.events.onStateChange({ data: 1 });
  assert.equal(view.reports.at(-1), "phemios-mtv-playing");
  view.events.onStateChange({ data: 0 });
  assert.equal(view.loads.at(-1), "dQw4w9WgXcQ");
});

test("repeated playlist publication does not reload the current clip or retire its pending skip", () => {
  const view = player(),
    ids = ["M7lc1UVf-VE", "z5rRZdiu1UE"];
  view.load(ids);
  view.load([...ids]);
  assert.equal(view.loads.length, 1);
  view.events.onError({ data: 150 });
  view.load([...ids]);
  view.tick();
  assert.equal(view.loads.length, 2);
  assert.notEqual(view.loads[0], view.loads[1]);
});

test("the public player announces readiness once and consumes a pre-ready selection once", () => {
  const view = player(false);
  view.load(["M7lc1UVf-VE"]);
  assert.equal(view.loads.length, 0);
  view.ready();
  assert.equal(view.loads.length, 1);
  assert.equal(view.reports.filter((type) => type === "phemios-mtv-ready").length, 1);
});

test("receiver permissions extend the official frame without removing existing media permissions", () => {
  assert.equal(player().frame.allow, "autoplay; fullscreen; presentation; remote-playback");
});

test("pause/resume keeps the loaded clip and rejects commands from other frames", () => {
  const view = player();
  view.load(["M7lc1UVf-VE"]);
  view.send("pause", {});
  assert.deepEqual(view.commands, []);
  view.send("pause");
  assert.equal(view.commands.at(-1), "pause");
  assert.equal(view.reports.at(-1), "phemios-mtv-paused");
  view.send("play");
  assert.equal(view.commands.at(-1), "play");
  assert.deepEqual(view.loads, ["M7lc1UVf-VE"]);
});

test("a paused programme cues its video and clicking it requests an admitted resume", () => {
  const view = player();
  view.load(["M7lc1UVf-VE"], undefined, true);
  assert.equal(view.loads.length, 0);
  assert.deepEqual(view.commands, ["cue:M7lc1UVf-VE"]);
  assert.equal(view.reports.at(-1), "phemios-mtv-paused");
  view.events.onStateChange({ data: 3 });
  view.events.onStateChange({ data: 1 });
  assert.equal(view.commands.at(-1), "pause");
  assert.equal(view.reports.includes("phemios-mtv-resume-requested"), true);
  view.events.onStateChange({ data: 1 });
  assert.equal(view.reports.at(-1), "phemios-mtv-resume-requested");
});

test("the related-window relay forwards only bounded public playback commands from its opener", () => {
  const opener = {},
    messages = [];
  let receive;
  const frame = {
    src: "http://127.0.0.1:12345/opaque/index.html",
    contentWindow: { postMessage: (...args) => messages.push(args) },
  };
  runInNewContext(readFileSync(new URL("../src/mtv/window-relay.js", import.meta.url), "utf8"), {
    window: {
      opener,
      addEventListener: (_event, listener) => {
        receive = listener;
      },
    },
    document: { querySelector: () => frame },
    URL,
  });
  const command = { type: "phemios-mtv-pause", ids: ["M7lc1UVf-VE"], paused: true, intent: 2 };
  const send = (message, source = opener) =>
    receive({ source, data: { type: "phemios-mtv-forward", message } });
  send(command, {});
  send({ ...command, ids: ["invalid-private-value"] });
  send({ event: "command", func: "eval", args: ["anything"] });
  assert.equal(messages.length, 0);
  send(command);
  assert.equal(messages.length, 1);
  assert.equal(messages[0][0], command);
  assert.equal(messages[0][1], "http://127.0.0.1:12345");
  const volume = JSON.stringify({ event: "command", func: "setVolume", args: [40] });
  const seek = JSON.stringify({ event: "command", func: "seekTo", args: [42.25, true] });
  send(volume, {});
  for (const message of [
    "{",
    "null",
    JSON.stringify({ event: "command", func: "eval", args: ["anything"] }),
    JSON.stringify({ event: "command", func: "setVolume", args: [101] }),
    JSON.stringify({ event: "command", func: "seekTo", args: [-1, true] }),
    JSON.stringify({ event: "command", func: "seekTo", args: [604801, true] }),
    JSON.stringify({ event: "command", func: "seekTo", args: [42.25, "true"] }),
  ])
    send(message);
  assert.equal(messages.length, 1);
  send(volume);
  send(seek);
  assert.equal(messages.length, 3);
  assert.equal(messages[1][0], volume);
  assert.equal(messages[2][0], seek);
  assert.equal(messages[2][1], "http://127.0.0.1:12345");
});

test("a click on the paused video requests resume even after YouTube buffers first", () => {
  const view = player();
  view.load(["M7lc1UVf-VE"]);
  view.send("pause");
  view.events.onStateChange({ data: 3 });
  view.events.onStateChange({ data: 1 });
  assert.equal(view.reports.at(-1), "phemios-mtv-resume-requested");
});

test("a transferred player restores the exact programme clip and fractional position", () => {
  const view = player();
  view.load(["M7lc1UVf-VE", "z5rRZdiu1UE"], undefined, true, {
    id: "z5rRZdiu1UE",
    position: 42.25,
  });
  assert.equal(view.commands[0], "cue:[object Object]");
  view.send("pause");
  const snapshot = view.payloads.findLast((message) => message.type === "phemios-mtv-bookmark");
  assert.equal(snapshot.detail.id, "z5rRZdiu1UE");
  assert.equal(snapshot.detail.position, 42.25);
  const next = player();
  next.load(["M7lc1UVf-VE", "z5rRZdiu1UE"], undefined, false, snapshot.detail);
  assert.equal(next.loads[0].videoId, "z5rRZdiu1UE");
  assert.equal(next.loads[0].startSeconds, 42.25);
});

test("loading a new programme ignores the retired video's Pause and End events", () => {
  const view = player();
  view.load(["M7lc1UVf-VE"]);
  view.events.onStateChange({ data: 1 });
  view.load(["z5rRZdiu1UE"]);
  const requests = view.reports.filter((type) => type === "phemios-mtv-pause-requested").length;
  view.events.onStateChange({ data: 2 });
  view.events.onStateChange({ data: 0 });
  assert.equal(view.loads.length, 2, "the selected clip loads exactly once");
  assert.equal(
    view.reports.filter((type) => type === "phemios-mtv-pause-requested").length,
    requests,
  );
  view.events.onStateChange({ data: 3 });
  view.events.onStateChange({ data: 1 });
  assert.equal(view.reports.at(-1), "phemios-mtv-playing");
  view.events.onStateChange({ data: 2 });
  assert.equal(
    view.reports.includes("phemios-mtv-pause-requested"),
    true,
    "an actual playing-video Pause still reaches the parent",
  );
});

test("an unavailable clip does not remain on the provider error card before advancing", () => {
  const view = player();
  view.load(["M7lc1UVf-VE", "z5rRZdiu1UE"]);
  view.events.onError({ data: 150 });
  assert.equal(view.delays.at(-1), 0);
  view.tick();
  assert.equal(view.loads.length, 2);
  assert.notEqual(view.loads[0], view.loads[1]);
});

test("parent-only volume and seek commands are bounded and never reload the clip", () => {
  const view = player();
  view.load(["M7lc1UVf-VE"]);
  view.media({ type: "phemios-mtv-volume", value: 0.4 }, {});
  view.media({ type: "phemios-mtv-volume", value: 2 });
  view.media({ type: "phemios-mtv-seek", id: "another-id", position: 40 });
  assert.deepEqual(view.commands, []);
  view.media({ type: "phemios-mtv-volume", value: 0.4 });
  view.media({ type: "phemios-mtv-seek", id: "M7lc1UVf-VE", position: 40 });
  assert.deepEqual(view.commands, ["volume:40", "seek:40"]);
  assert.deepEqual(view.loads, ["M7lc1UVf-VE"]);
});

test("only the current YouTube child and opaque capture token forward PCM", () => {
  const view = player();
  const token = "a".repeat(32);
  view.media({ type: "phemios-mtv-capture", token });
  const data = {
    type: "phemios-pcm",
    packet: { token, voice: "decoder", sequence: 1, samples: [0.2, -0.2] },
  };
  view.media(data, {}, "https://www.youtube.com");
  view.media(data, view.frame.contentWindow, "https://unrelated.example");
  view.media(
    { ...data, packet: { ...data.packet, token: "b".repeat(32) } },
    view.frame.contentWindow,
    "https://www.youtube.com",
  );
  assert.equal(view.reports.filter((type) => type === "phemios-mtv-pcm").length, 0);
  view.media(data, view.frame.contentWindow, "https://www.youtube.com");
  assert.equal(view.reports.filter((type) => type === "phemios-mtv-pcm").length, 1);
});
