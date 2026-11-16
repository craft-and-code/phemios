import { expect, it, vi } from "vitest";
import { EqualizerController } from "../../packages/ui/equalizer-editor";
import { document, view, deferred } from "./equalizer-editor.test-support";
it("edits a complete opaque profile and applies only after explicit validation", async () => {
  const commit = vi.fn(),
    inspect = vi.fn(async (text, rate) => view(text, rate));
  const model = new EqualizerController(
    { scope: () => "A", disabled: () => false, read: async () => document(), inspect, commit },
    () => {},
  );
  await model.load();
  await model.edit((eq) => {
    eq.mode = "graphic_31";
    eq.graphic.third![17] = 6;
  });
  expect(commit).not.toHaveBeenCalled();
  await model.apply();
  const saved = JSON.parse(commit.mock.calls[0]![0]);
  expect(saved.impulse).toEqual(JSON.parse(document()).impulse);
  expect(saved.owner).toBe("A");
  expect(saved.equalizer.graphic.third[17]).toBe(6);
  expect(model.state.dirty).toBe(false);
});
it("a retired read cannot publish another owner's document or request inspection", async () => {
  const pending = deferred<string>();
  let scope = "A";
  const inspect = vi.fn(async (text, rate) => view(text, rate));
  const model = new EqualizerController(
    {
      scope: () => scope,
      disabled: () => false,
      read: () => pending.promise,
      inspect,
      commit: vi.fn(),
    },
    () => {},
  );
  const loading = model.load();
  scope = "B";
  model.retire();
  pending.resolve(document());
  await loading;
  expect(model.state.document).toBeNull();
  expect(model.state.view).toBeNull();
  expect(inspect).not.toHaveBeenCalled();
});
it("keeps the drawn response during a same-owner refresh without admitting the old draft", async () => {
  const commit = vi.fn(),
    operate = vi.fn();
  let raw = document("first");
  const model = new EqualizerController(
    {
      scope: () => raw,
      disabled: () => false,
      read: async () => {
        if (!raw) throw Error("Profile unavailable");
        return raw;
      },
      inspect: async (text, rate) => view(text, rate),
      commit,
      operate,
    },
    () => {},
  );
  await model.load();
  const response = model.state.view;
  raw = "";
  model.retire(true);
  await model.load();
  expect(model.state.view).toBe(response);
  expect(model.state.document).toBeNull();
  expect(model.state.error).toContain("Profile unavailable");
  expect(model.beginGesture()).toBeNull();
  await model.operation({ action: "equalizer_reset" });
  await model.apply();
  expect(operate).not.toHaveBeenCalled();
  expect(commit).not.toHaveBeenCalled();
  raw = document("next");
  await model.load();
  expect(model.state.document).toBe(raw);
  expect(model.state.view).not.toBe(response);
  model.retire();
  expect(model.state.view).toBeNull();
});
it("a stale response cannot overwrite a newer loaded profile", async () => {
  const pending = deferred<string>();
  let calls = 0;
  const model = new EqualizerController(
    {
      scope: () => "A",
      disabled: () => false,
      read: async () => document(String(++calls)),
      inspect: async (text, rate) => (calls === 1 ? pending.promise : view(text, rate)),
      commit: vi.fn(),
    },
    () => {},
  );
  const first = model.load();
  await Promise.resolve();
  await model.load();
  pending.resolve(view(document("old"), 48000));
  await first;
  expect(JSON.parse(model.state.document!).owner).toBe("2");
});
it("failed native edits preserve the previous valid draft and block application", async () => {
  const commit = vi.fn();
  let reject = false;
  const model = new EqualizerController(
    {
      scope: () => "A",
      disabled: () => false,
      read: async () => document(),
      inspect: async (text, rate) => {
        if (reject) throw Error("Nyquist");
        return view(text, rate);
      },
      commit,
    },
    () => {},
  );
  await model.load();
  await model.edit((eq) => {
    eq.enabled = true;
  });
  const valid = model.state.document;
  reject = true;
  await model.edit((eq) => {
    eq.bands[0]!.frequency_hz = 30000;
  });
  await model.apply();
  expect(model.state.document).toBe(valid);
  expect(model.state.error).toContain("Nyquist");
  expect(commit).not.toHaveBeenCalled();
});
it("display-clock changes do not change or apply the DSP intent", async () => {
  const commit = vi.fn();
  const model = new EqualizerController(
    {
      scope: () => "A",
      disabled: () => false,
      read: async () => document(),
      inspect: async (text, rate) => view(text, rate),
      commit,
    },
    () => {},
  );
  await model.load();
  await model.rate(96000);
  expect(model.state.view!.response.sample_rate).toBe(96000);
  expect(model.state.dirty).toBe(false);
  await model.apply();
  expect(commit).not.toHaveBeenCalled();
});
it("a retired application cannot clear the next owner's draft", async () => {
  const pending = deferred<void>();
  let scope = "A";
  const model = new EqualizerController(
    {
      scope: () => scope,
      disabled: () => false,
      read: async () => document(scope),
      inspect: async (text, rate) => view(text, rate),
      commit: () => pending.promise,
    },
    () => {},
  );
  await model.load();
  await model.edit((eq) => {
    eq.enabled = true;
  });
  const applying = model.apply();
  scope = "B";
  model.retire();
  await model.load();
  await model.edit((eq) => {
    eq.enabled = true;
  });
  pending.resolve();
  await applying;
  expect(JSON.parse(model.state.document!).owner).toBe("B");
  expect(model.state.dirty).toBe(true);
  expect(model.state.busy).toBe(false);
});

it("rapid edits are serialized and keep both validated changes", async () => {
  const pending = deferred<string>();
  let calls = 0;
  const inspect = vi.fn(async (text, rate) => {
    calls++;
    return calls === 2 ? pending.promise : view(text, rate);
  });
  const model = new EqualizerController(
    {
      scope: () => "A",
      disabled: () => false,
      read: async () => document(),
      inspect,
      commit: vi.fn(),
    },
    () => {},
  );
  await model.load();
  const first = model.edit((eq) => {
    eq.enabled = true;
  });
  await model.edit((eq) => {
    eq.bands[0]!.gain_db = 4;
  });
  pending.resolve(view(inspect.mock.calls[1]![0], 48000));
  await first;
  const saved = JSON.parse(model.state.document!);
  expect(saved.equalizer.enabled).toBe(true);
  expect(saved.equalizer.bands[0].gain_db).toBe(4);
  expect(inspect).toHaveBeenCalledTimes(3);
});

it("a failed display-clock inspection preserves the clock and valid draft together", async () => {
  const model = new EqualizerController(
    {
      scope: () => "A",
      disabled: () => false,
      read: async () => document(),
      inspect: async (text, rate) => {
        if (rate === 8000) throw Error("Frequency exceeds Nyquist");
        return view(text, rate);
      },
      commit: vi.fn(),
    },
    () => {},
  );
  await model.load();
  await model.edit((eq) => {
    eq.bands[0]!.gain_db = 4;
  });
  const draft = model.state.document;
  await model.rate(8000);
  expect(model.state.rate).toBe(48000);
  expect(model.state.view!.response.sample_rate).toBe(48000);
  expect(model.state.document).toBe(draft);
  expect(model.state.dirty).toBe(true);
  expect(model.state.error).toContain("Nyquist");
});

it("a failed first inspection can be retried with another display clock", async () => {
  const model = new EqualizerController(
    {
      scope: () => "A",
      disabled: () => false,
      read: async () => document(),
      inspect: async (text, rate) => {
        if (rate === 48000) throw Error("Frequency exceeds Nyquist");
        return view(text, rate);
      },
      commit: vi.fn(),
    },
    () => {},
  );
  await model.load();
  expect(model.state.view).toBeNull();
  expect(model.state.error).toContain("Nyquist");
  await model.rate(96000);
  await model.load();
  expect(model.state.rate).toBe(96000);
  expect(model.state.view!.response.sample_rate).toBe(96000);
  expect(model.state.error).toBe("");
  expect(model.state.dirty).toBe(false);
});
