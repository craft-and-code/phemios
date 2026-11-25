import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
const script = readFileSync(new URL("../core/src/mtv_player/player.js", import.meta.url), "utf8");
function player(ready = true) {
  const parent = {},
    loads = [],
    reports = [],
    timers = new Map(),
    frame = { allow: "autoplay; fullscreen" };
  let receive,
    events,
    timer = 0;
  parent.postMessage = (message) => reports.push(message.type);
  const window = {
    addEventListener: (_type, callback) => {
      receive = callback;
    },
  };
  const context = {
    window,
    parent,
    location: { origin: "http://127.0.0.1:12345" },
    setTimeout: (callback) => {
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
    loads,
    reports,
    events,
    load: (ids, source = parent) => receive({ source, data: { type: "phemios-mtv-load", ids } }),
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
