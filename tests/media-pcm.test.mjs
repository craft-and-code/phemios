import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";
const base = new URL("../", import.meta.url);
const worklet = readFileSync(new URL("src/library/media-pcm-worklet.js", base), "utf8");
function fixture() {
  let Processor;
  const packets = [];
  class AudioWorkletProcessor {
    port = { postMessage: (data) => packets.push(data) };
  }
  runInNewContext(worklet, {
    AudioWorkletProcessor,
    Float32Array,
    ArrayBuffer,
    registerProcessor: (name, type) => {
      assert.equal(name, "phemios-pcm");
      Processor = type;
    },
  });
  const node = new Processor();
  const pump = (left = new Float32Array(128).fill(0.25), right) => {
    const output = [new Float32Array(left.length).fill(9), new Float32Array(left.length).fill(9)];
    node.process([[left, ...(right ? [right] : [])]], [output]);
    assert.ok(
      output.every((channel) => channel.every((v) => v === 0)),
      "raw output must stay silent",
    );
  };
  return { node, packets, pump };
}
test("decoded mono is copied to stereo without an unprocessed audible output", () => {
  const f = fixture();
  f.node.port.onmessage({ data: { kind: "token", token: "a".repeat(32) } });
  for (let i = 0; i < 8; i++) f.pump();
  assert.equal(f.packets.length, 1);
  assert.equal(f.packets[0].token, "a".repeat(32));
  assert.equal(f.packets[0].sequence, 1);
  assert.ok(f.packets[0].samples.every((v) => v === 0.25));
});
test("stereo channel order and a new token never mix a partial old block", () => {
  const f = fixture();
  f.pump();
  f.node.port.onmessage({ data: { kind: "token", token: "b".repeat(32) } });
  for (let i = 0; i < 8; i++)
    f.pump(new Float32Array(128).fill(0.5), new Float32Array(128).fill(-0.5));
  const samples = f.packets[0].samples;
  assert.equal(samples.length, 2048);
  assert.ok(samples.every((v, i) => v === (i % 2 ? -0.5 : 0.5)));
});
test("backpressure fails visibly and never leaks raw PCM", () => {
  const f = fixture();
  for (let i = 0; i < 80; i++) f.pump();
  assert.equal(f.packets.filter((p) => p.kind === "error").length, 1);
  assert.equal(f.packets.filter((p) => p.kind === "pcm").length, 4);
});
test("returned buffers allow sustained bounded streaming", () => {
  const f = fixture();
  let cursor = 0;
  for (let block = 0; block < 100; block++) {
    for (let i = 0; i < 8; i++) f.pump();
    const packet = f.packets[cursor++];
    assert.equal(packet.kind, "pcm");
    f.node.port.onmessage({ data: { kind: "buffer", buffer: packet.samples.buffer } });
  }
  assert.equal(f.node.pool.length, 3);
});
const bootstrap = readFileSync(new URL("src-tauri/src/media_frame_bootstrap.js", base), "utf8");
test("native decoder initialization leaves unrelated and account documents untouched", () => {
  for (const location of [
    { protocol: "http:", hostname: "www.youtube.com", pathname: "/embed/123" },
    { protocol: "https:", hostname: "www.youtube.com", pathname: "/watch" },
    { protocol: "https:", hostname: "unrelated.example", pathname: "/embed/123" },
  ])
    runInNewContext(bootstrap, { location });
});
test("reattaching a paused media element reconnects its sole decoder source", async () => {
  const client = readFileSync(new URL("src/library/media-capture-client.js", base), "utf8");
  let creations = 0,
    connections = 0;
  class AudioContext {
    sampleRate = 48000;
    destination = {};
    audioWorklet = { addModule: async () => {} };
    createMediaElementSource() {
      creations++;
      return {
        connect() {
          connections++;
        },
        disconnect() {},
      };
    }
    createGain() {
      return { connect() {}, disconnect() {} };
    }
    createConstantSource() {
      return { offset: { value: 0 }, connect() {}, start() {}, stop() {}, disconnect() {} };
    }
    resume() {
      return Promise.resolve();
    }
    close() {
      return Promise.resolve();
    }
  }
  class AudioWorkletNode {
    port = { postMessage() {}, close() {} };
    connect() {}
    disconnect() {}
  }
  const scope = {
    AudioContext,
    AudioWorkletNode,
    AbortSignal,
    crypto: { randomUUID: () => "voice" },
  };
  runInNewContext(client, scope);
  const graph = await scope.__phemiosCreatePcmCapture({
    moduleUrl: "self.js",
    packet() {},
    error() {},
  });
  const audio = { paused: true };
  const detach = await graph.attach(audio);
  detach();
  const again = await graph.attach(audio);
  again();
  await graph.close();
  assert.equal(creations, 1, "a media element may only have one MediaElementAudioSourceNode");
  assert.equal(connections, 2, "resume must reconnect the decoder instead of staying silent");
});

test("an official embedded player waits for its parent's token and attaches before playback", async () => {
  const listeners = new Map(),
    parent = {},
    posts = [],
    operations = [];
  const graph = {
    setToken: (token) => operations.push(token),
    attach: async () => operations.push("attach"),
    close: async () => {},
    park: async () => operations.push("park"),
  };
  class HTMLMediaElement {
    pause() {}
    async play() {
      operations.push("play");
    }
  }
  const scope = {
    location: { protocol: "https:", hostname: "www.youtube.com", pathname: "/embed/example" },
    parent: { ...parent, postMessage: (message) => posts.push(message) },
    HTMLMediaElement,
    DOMException,
    document: { querySelectorAll: () => [] },
    Element: class {},
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    window: { addEventListener: (type, callback) => listeners.set(type, callback) },
    AbortSignal,
    __PHEMIOS_PCM_WORKLET__: "worklet",
    __phemiosCreatePcmCapture: async () => graph,
  };
  runInNewContext(bootstrap, scope);
  const token = "c".repeat(32),
    receive = listeners.get("message");
  receive({ source: {}, data: { type: "phemios-pcm-enable", token } });
  receive({ source: scope.parent, data: { type: "phemios-pcm-enable", token } });
  await new HTMLMediaElement().play();
  assert.deepEqual(operations, [token, "attach", "play"]);
  assert.equal(posts[0].type, "phemios-pcm-ready");
  receive({ source: scope.parent, data: { type: "phemios-pcm-park", token } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(posts.at(-1).type, "phemios-pcm-parked");
  const count = operations.length;
  await assert.rejects(() => new HTMLMediaElement().play(), { name: "AbortError" });
  assert.equal(operations.length, count, "a parked decoder cannot reclaim the output");
  assert.equal(posts.at(-1).type, "phemios-pcm-resume-requested");
  receive({ source: scope.parent, data: { type: "phemios-pcm-enable", token: "d".repeat(32) } });
  await new HTMLMediaElement().play();
  assert.equal(operations.at(-1), "play");
  listeners.get("pagehide")();
});
test("a new admitted capture can resume after bounded backpressure was reported", () => {
  const f = fixture();
  for (let i = 0; i < 40; i++) f.pump();
  for (const packet of f.packets.filter((p) => p.kind === "pcm"))
    f.node.port.onmessage({ data: { kind: "buffer", buffer: packet.samples.buffer } });
  const previous = f.packets.length;
  f.node.port.onmessage({ data: { kind: "token", token: "d".repeat(32) } });
  for (let i = 0; i < 8; i++) f.pump();
  assert.equal(f.packets.length, previous + 1);
  assert.equal(f.packets.at(-1).token, "d".repeat(32));
});

test("the production PCM graph emits an app-owned worklet script admitted by the native CSP", async () => {
  const { build } = await import("vite");
  const result = await build({
    configFile: fileURLToPath(new URL("vite.config.ts", base)),
    publicDir: false,
    logLevel: "silent",
    build: {
      write: false,
      rolldownOptions: {
        input: fileURLToPath(new URL("src/library/media-pcm.ts", base)),
        preserveEntrySignatures: "strict",
      },
    },
  });
  const script = result.output.find(
    (item) => item.type === "asset" && Buffer.from(item.source).toString("utf8") === worklet,
  );
  assert.ok(
    script,
    "The native CSP refuses data: audio scripts; retain a real same-origin worklet asset.",
  );
  assert.ok(
    result.output.some((item) => item.type === "chunk" && item.code.includes(script.fileName)),
    "The PCM graph must actually reference its emitted worklet.",
  );
});
