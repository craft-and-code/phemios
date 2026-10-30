import { expect, it, vi } from "vitest";
import { EqualizerController } from "../../packages/ui/equalizer-editor";
const controls = () => ({
  enabled: false,
  mode: "parametric",
  band_count: 1,
  bands: [{ enabled: true, kind: "bell", frequency_hz: 640, gain_db: 0, q: 2 }],
  graphic: { octave: Array(10).fill(0), two_thirds: Array(15).fill(0), third: Array(31).fill(0) },
  channels_linked: true,
  right: null,
});
const document = (owner = "A") =>
  JSON.stringify({
    version: 1,
    processing: "shared",
    equalizer: controls(),
    impulse: { sample_rate: 48000, channels: [[0.5, 0.25]] },
    owner,
  });
const view = (text: string, rate: number) => {
  const equalizer = JSON.parse(text).equalizer;
  const channel = {
    graphic_key: null,
    bands: equalizer.bands,
    sum_db: Array(16).fill(0),
    bands_db: equalizer.bands.map(() => Array(16).fill(0)),
  };
  return JSON.stringify({
    version: 1,
    equalizer,
    modes: ["parametric", "graphic_31"],
    kinds: ["bell"],
    gain_kinds: ["bell"],
    default_band: equalizer.bands[0],
    limits: { frequency_hz: [10, 96000], gain_db: [-24, 24], q: [0.1, 20], band_count: [1, 32] },
    response: {
      sample_rate: rate,
      frequencies_hz: Array.from({ length: 16 }, (_, i) => 10 + i),
      channels: [channel, channel],
    },
  });
};
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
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
