import { expect, it, vi } from "vitest";
import { EqualizerController } from "../../packages/ui/equalizer-editor";
import { document, view, deferred } from "./equalizer-editor.test-support";

function editor(commit = vi.fn(async (_text: string, _base?: string) => {})) {
  const host = {
    scope: () => "owner",
    disabled: () => false,
    live: () => true,
    operate: undefined as ((text: string, request: string) => Promise<string>) | undefined,
    read: async () => document(),
    inspect: async (text: string, rate: number) => view(text, rate),
    commit,
  };
  const model = new EqualizerController(host, () => {});
  return { model, commit, host };
}
it("applies a validated manual EQ change live against its loaded baseline", async () => {
  const { model, commit } = editor();
  await model.load();
  await model.edit((eq) => {
    eq.enabled = true;
    eq.bands[0]!.gain_db = 3;
  });
  expect(commit).toHaveBeenCalledOnce();
  const [saved, baseline] = commit.mock.calls[0]!;
  expect(JSON.parse(saved).equalizer.bands[0].gain_db).toBe(3);
  expect(baseline).toBe(document());
  expect(model.state.dirty).toBe(false);
});
it("serializes live applications and preserves the final validated target", async () => {
  const pending = deferred<void>();
  const commit = vi.fn(async (_text: string, _base?: string) => {
    if (commit.mock.calls.length === 1) await pending.promise;
  });
  const { model } = editor(commit);
  await model.load();
  const first = model.edit((eq) => {
    eq.bands[0]!.gain_db = 2;
  });
  await vi.waitFor(() => expect(commit).toHaveBeenCalledOnce());
  await model.edit((eq) => {
    eq.bands[0]!.gain_db = 4;
  });
  expect(commit).toHaveBeenCalledOnce();
  pending.resolve();
  await first;
  expect(commit).toHaveBeenCalledTimes(2);
  expect(JSON.parse(commit.mock.calls[1]![0]).equalizer.bands[0].gain_db).toBe(4);
  expect(commit.mock.calls[1]![1]).toBe(commit.mock.calls[0]![0]);
});
it("restores the original audible curve when a live gesture is cancelled", async () => {
  const { model, commit, host } = editor();
  await model.load();
  // The recorded operation adapter changes controls only; it calculates no DSP response.
  host.operate = async (text) => {
    const profile = JSON.parse(text);
    profile.equalizer.bands[0].gain_db = 6;
    return JSON.stringify({
      version: 1,
      profile,
      view: JSON.parse(view(JSON.stringify(profile), 48000)),
    });
  };
  const gesture = model.beginGesture()!;
  await model.point(gesture, { action: "equalizer_point" });
  expect(commit).toHaveBeenCalledOnce();
  model.endGesture(gesture, true);
  await vi.waitFor(() => expect(commit).toHaveBeenCalledTimes(2));
  expect(JSON.parse(commit.mock.calls[1]![0]).equalizer.bands[0].gain_db).toBe(0);
  expect(model.state.gesturing).toBe(false);
});
it("does not auto-apply a failed inspection or an advanced pending draft", async () => {
  const { model, commit, host } = editor();
  await model.load();
  host.operate = async (text) => {
    const profile = JSON.parse(text);
    profile.crossfeed = 0.2;
    return JSON.stringify({
      version: 1,
      profile,
      view: JSON.parse(view(JSON.stringify(profile), 48000)),
    });
  };
  await model.operation({ action: "effects_patch", settings: { crossfeed: 0.2 } });
  await model.edit((eq) => {
    eq.bands[0]!.gain_db = 2;
  });
  expect(commit).not.toHaveBeenCalled();
  await model.apply();
  expect(commit).toHaveBeenCalledOnce();
  host.inspect = async () => {
    throw Error("Invalid filter");
  };
  await model.edit((eq) => {
    eq.bands[0]!.gain_db = 50;
  });
  expect(commit).toHaveBeenCalledOnce();
  expect(model.state.error).toContain("Invalid filter");
});

it("restores the last clean audible snapshot after a live update was refused", async () => {
  const commit = vi.fn(async (_text: string, _base?: string) => {
    if (commit.mock.calls.length === 2) throw Error("Native update refused");
  });
  const { model, host } = editor(commit);
  host.operate = async (text, request) => {
    const profile = JSON.parse(text);
    profile.equalizer.bands[0].gain_db = JSON.parse(request).gain;
    return JSON.stringify({
      version: 1,
      profile,
      view: JSON.parse(view(JSON.stringify(profile), 48000)),
    });
  };
  await model.load();
  const gesture = model.beginGesture()!;
  await model.point(gesture, { action: "equalizer_point", gain: 2 });
  await model.point(gesture, { action: "equalizer_point", gain: 4 });
  expect(model.state.error).toContain("Native update refused");
  model.endGesture(gesture, true);
  await vi.waitFor(() => expect(commit).toHaveBeenCalledTimes(3));
  expect(JSON.parse(commit.mock.calls[2]![0]).equalizer.bands[0].gain_db).toBe(0);
  expect(model.state.dirty).toBe(false);
});

it("keeps an advanced pending draft manual when its EQ gesture is cancelled", async () => {
  const { model, host, commit } = editor();
  await model.load();
  host.operate = async (text, request) => {
    const profile = JSON.parse(text),
      operation = JSON.parse(request);
    if (operation.action === "effects_patch") profile.crossfeed = 0.2;
    else profile.equalizer.bands[0].gain_db = 6;
    return JSON.stringify({
      version: 1,
      profile,
      view: JSON.parse(view(JSON.stringify(profile), 48000)),
    });
  };
  await model.operation({ action: "effects_patch", settings: { crossfeed: 0.2 } });
  const snapshot = model.state.document;
  const gesture = model.beginGesture()!;
  await model.point(gesture, { action: "equalizer_point" });
  model.endGesture(gesture, true);
  await vi.waitFor(() => expect(model.state.document).toBe(snapshot));
  expect(commit).not.toHaveBeenCalled();
  expect(model.state.dirty).toBe(true);
});

it("resumes live EQ on the next valid edit after a temporary native refusal", async () => {
  const commit = vi.fn(async (_text: string, _base?: string) => {
    if (commit.mock.calls.length === 1) throw Error("Temporarily busy");
  });
  const { model } = editor(commit);
  await model.load();
  await model.edit((eq) => {
    eq.bands[0]!.gain_db = 2;
  });
  expect(model.state.error).toContain("Temporarily busy");
  await model.edit((eq) => {
    eq.bands[0]!.gain_db = 4;
  });
  expect(commit).toHaveBeenCalledTimes(2);
  expect(JSON.parse(commit.mock.calls[1]![0]).equalizer.bands[0].gain_db).toBe(4);
  expect(model.state.dirty).toBe(false);
  expect(model.state.error).toBe("");
});

it("keeps a refused advanced draft explicit through later EQ edits and cancellation", async () => {
  const commit = vi.fn(async (_text: string, _base?: string) => {
    throw Error("Temporarily busy");
  });
  const { model, host } = editor(commit);
  host.operate = async (text, request) => {
    const profile = JSON.parse(text),
      operation = JSON.parse(request);
    if (operation.action === "effects_patch") profile.crossfeed = 0.2;
    else profile.equalizer.bands[0].gain_db = 6;
    return JSON.stringify({
      version: 1,
      profile,
      view: JSON.parse(view(JSON.stringify(profile), 48000)),
    });
  };
  await model.load();
  await model.operation({ action: "effects_patch" });
  await model.apply();
  expect(model.state.error).toContain("Temporarily busy");
  const gesture = model.beginGesture()!;
  await model.point(gesture, { action: "equalizer_point" });
  model.endGesture(gesture, true);
  await vi.waitFor(() => expect(model.state.busy).toBe(false));
  await model.edit((eq) => {
    eq.bands[0]!.gain_db = 2;
  });
  expect(commit).toHaveBeenCalledOnce();
  expect(model.state.dirty).toBe(true);
  expect(JSON.parse(model.state.document!).crossfeed).toBe(0.2);
});
it("cancels a retried live gesture back to its last acknowledged audible profile", async () => {
  const commit = vi.fn(async (_text: string, _base?: string) => {
    if (commit.mock.calls.length === 1) throw Error("Temporarily busy");
  });
  const { model, host } = editor(commit);
  host.operate = async (text) => {
    const profile = JSON.parse(text);
    profile.equalizer.bands[0].gain_db = 6;
    return JSON.stringify({
      version: 1,
      profile,
      view: JSON.parse(view(JSON.stringify(profile), 48000)),
    });
  };
  await model.load();
  await model.edit((eq) => {
    eq.bands[0]!.gain_db = 2;
  });
  const gesture = model.beginGesture()!;
  await model.point(gesture, { action: "equalizer_point" });
  model.endGesture(gesture, true);
  await vi.waitFor(() =>
    expect(JSON.parse(model.state.document!).equalizer.bands[0].gain_db).toBe(0),
  );
  expect(JSON.parse(commit.mock.calls.at(-1)![0]).equalizer.bands[0].gain_db).toBe(0);
  expect(model.state.dirty).toBe(false);
  await model.edit((eq) => {
    eq.bands[0]!.gain_db = 4;
  });
  expect(JSON.parse(commit.mock.calls.at(-1)![0]).equalizer.bands[0].gain_db).toBe(4);
  expect(model.state.dirty).toBe(false);
});
