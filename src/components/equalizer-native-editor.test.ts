import { expect, it, vi } from "vitest";
import { EqualizerController } from "../../packages/ui/equalizer-editor";
import { document, view, deferred } from "./equalizer-editor.test-support";
const reply = (text: string) =>
  JSON.stringify({ version: 1, profile: JSON.parse(text), view: JSON.parse(view(text, 48000)) });
const changed = (text: string, gain: number) => {
  const profile = JSON.parse(text);
  profile.equalizer.bands[0].gain_db = gain;
  return JSON.stringify(profile);
};
it("native operations receive raw normalized input and retain the complete opaque result", async () => {
  const operate = vi.fn(async (text: string, _request: string) => reply(changed(text, 3))),
    commit = vi.fn();
  const model = new EqualizerController(
    {
      scope: () => "A",
      disabled: () => false,
      read: async () => document(),
      inspect: async (text, rate) => view(text, rate),
      operate,
      commit,
    },
    () => {},
  );
  await model.load();
  await model.operation({
    action: "equalizer_point",
    channel: 0,
    band: 0,
    position: { x: 0.37, y: 0.12 },
  });
  expect(JSON.parse(operate.mock.calls[0]![1])).toEqual({
    action: "equalizer_point",
    channel: 0,
    band: 0,
    position: { x: 0.37, y: 0.12 },
    sample_rate: 48000,
  });
  expect(JSON.parse(model.state.document!).impulse).toEqual(JSON.parse(document()).impulse);
  expect(commit).not.toHaveBeenCalled();
  await model.apply();
  expect(JSON.parse(commit.mock.calls[0]![0]).equalizer.bands[0].gain_db).toBe(3);
});
it("cancel restores the exact pre-gesture draft and retires a late point response", async () => {
  const pending = deferred<string>();
  const model = new EqualizerController(
    {
      scope: () => "A",
      disabled: () => false,
      read: async () => document(),
      inspect: async (text, rate) => view(text, rate),
      operate: () => pending.promise,
      commit: vi.fn(),
    },
    () => {},
  );
  await model.load();
  const original = model.state;
  const id = model.beginGesture()!;
  const moving = model.point(id, {
    action: "equalizer_point",
    channel: 0,
    band: 0,
    position: { x: 0.2, y: 0.2 },
  });
  model.endGesture(id, true);
  pending.resolve(reply(changed(document(), 8)));
  await moving;
  expect(model.state.document).toBe(original.document);
  expect(model.state.view).toBe(original.view);
  expect(model.state.dirty).toBe(original.dirty);
  expect(model.state.busy).toBe(false);
});
it("pointer moves coalesce to the latest position while an inspection is pending", async () => {
  const pending = deferred<string>();
  let calls = 0;
  const operate = vi.fn(async (text: string, request: string) => {
    calls++;
    return calls === 1 ? pending.promise : reply(changed(text, JSON.parse(request).position.y));
  });
  const model = new EqualizerController(
    {
      scope: () => "A",
      disabled: () => false,
      read: async () => document(),
      inspect: async (text, rate) => view(text, rate),
      operate,
      commit: vi.fn(),
    },
    () => {},
  );
  await model.load();
  const id = model.beginGesture()!;
  const first = model.point(id, {
    action: "equalizer_point",
    channel: 0,
    band: 0,
    position: { y: 0.1 },
  });
  for (const y of [0.2, 0.3, 0.4])
    await model.point(id, { action: "equalizer_point", channel: 0, band: 0, position: { y } });
  model.endGesture(id);
  pending.resolve(reply(changed(document(), 0.1)));
  await first;
  expect(operate).toHaveBeenCalledTimes(2);
  expect(JSON.parse(operate.mock.calls[1]![1]).position.y).toBe(0.4);
  expect(JSON.parse(model.state.document!).equalizer.bands[0].gain_db).toBe(0.4);
});
it("owner retirement during AutoEq import prevents publication and application", async () => {
  const pending = deferred<string>();
  let scope = "A";
  const commit = vi.fn();
  const model = new EqualizerController(
    {
      scope: () => scope,
      disabled: () => false,
      read: async () => document(scope),
      inspect: async (text, rate) => view(text, rate),
      operate: () => pending.promise,
      commit,
    },
    () => {},
  );
  await model.load();
  const importing = model.operation({ action: "autoeq_import", channel: 0, text: "fixture" });
  scope = "B";
  model.retire();
  await model.load();
  pending.resolve(reply(changed(document("A"), 9)));
  await importing;
  await model.apply();
  expect(JSON.parse(model.state.document!).owner).toBe("B");
  expect(model.state.dirty).toBe(false);
  expect(commit).not.toHaveBeenCalled();
});
it("an invalid native import or old-core reply cannot replace a valid draft", async () => {
  let bad = false;
  const model = new EqualizerController(
    {
      scope: () => "A",
      disabled: () => false,
      read: async () => document(),
      inspect: async (text, rate) => view(text, rate),
      operate: async () => {
        if (bad) return document();
        throw Error("Unsupported filter");
      },
      commit: vi.fn(),
    },
    () => {},
  );
  await model.load();
  const original = model.state.document;
  await model.operation({ action: "autoeq_import", channel: 0, text: "bad" });
  expect(model.state.document).toBe(original);
  expect(model.state.error).toContain("Unsupported filter");
  bad = true;
  await model.operation({ action: "autoeq_import", channel: 0, text: "fixture" });
  expect(model.state.document).toBe(original);
  expect(model.state.error).toContain("current Aède core");
});
it("queued native keyboard edits preserve earlier form edits and refuse Apply mid-drag", async () => {
  const pending = deferred<string>(),
    commit = vi.fn();
  const model = new EqualizerController(
    {
      scope: () => "A",
      disabled: () => false,
      read: async () => document(),
      inspect: async (text, rate) => view(text, rate),
      operate: () => pending.promise,
      commit,
    },
    () => {},
  );
  await model.load();
  await model.edit((eq) => {
    eq.enabled = true;
  });
  const id = model.beginGesture()!;
  await model.apply();
  expect(commit).not.toHaveBeenCalled();
  model.endGesture(id);
  const operation = model.operation({
    action: "equalizer_point",
    channel: 0,
    band: 0,
    key: "ArrowUp",
  });
  await model.edit((eq) => {
    eq.bands[0]!.q = 4;
  });
  pending.resolve(reply(changed(model.state.document!, 3)));
  await operation;
  expect(JSON.parse(model.state.document!).equalizer.enabled).toBe(true);
  expect(JSON.parse(model.state.document!).equalizer.bands[0]).toMatchObject({ gain_db: 3, q: 4 });
});

it("Q-width gestures forward only raw endpoint geometry to Aède", async () => {
  const operate = vi.fn(async (text: string, _request: string) => reply(text));
  const model = new EqualizerController(
    {
      scope: () => "A",
      disabled: () => false,
      read: async () => document(),
      inspect: async (text, rate) => view(text, rate),
      operate,
      commit: vi.fn(),
    },
    () => {},
  );
  await model.load();
  const id = model.beginGesture()!;
  await model.point(id, {
    action: "equalizer_point",
    channel: 0,
    band: 0,
    position: { q_x: 0.72, q_right: true },
  });
  expect(JSON.parse(operate.mock.calls[0]![1]).position).toEqual({ q_x: 0.72, q_right: true });
  model.endGesture(id, true);
  expect(model.state.dirty).toBe(false);
});
