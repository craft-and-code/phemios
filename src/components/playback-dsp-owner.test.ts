import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import type { EqualizerEditorProps } from "../../packages/ui/EqualizerEditor";
import type { PresetLibraryProps } from "../../packages/ui/preset-library";
import { EqualizerController } from "../../packages/ui/equalizer-editor";
import { createPresetLibrary } from "../../packages/ui/preset-library";
import { deferred, document, view } from "./equalizer-editor.test-support";
import { PlaybackEqualizer } from "./PlaybackEqualizer";
import { PlaybackPresets } from "./PlaybackPresets";
const state = vi.hoisted(() => ({
  player: {} as Record<string, unknown>,
  owner: () => ({}) as object,
  equalizer: undefined as EqualizerEditorProps | undefined,
  presets: undefined as PresetLibraryProps | undefined,
}));
vi.mock("../../packages/ui", () => ({
  EqualizerEditor: (props: EqualizerEditorProps) => {
    state.equalizer = props;
  },
  PresetLibrary: (props: PresetLibraryProps) => {
    state.presets = props;
  },
}));
vi.mock("../library/context", () => ({ useLibrary: () => ({ player: state.player }) }));
vi.mock("../library/account-preferences", () => ({
  interfaceProfileIdentity: () => state.owner(),
}));
vi.mock("../platform/desktop", () => ({ playbackProfile: vi.fn(), playbackPresets: vi.fn() }));
vi.mock("../i18n", () => ({ t: (text: string) => text }));
vi.mock("./playbackDspLabels", () => ({ createDspLabels: () => () => ({}) }));
function setup() {
  const [context, setContext] = createSignal({ owner: {}, revision: 0, telemetry: 0 });
  const settings = { normalize: "off", bass: 0, treble: 0 };
  state.owner = () => context().owner;
  state.player = {
    dsp: () => {
      context();
      return settings;
    },
    profileRevision: () => context().revision,
    equalizerRevision: () => context().revision,
    busy: () => false,
    isCd: () => false,
    policy: () => "dsp",
    device: () => "",
  };
  return { context, setContext };
}
it("an EQ read from the preceding account cannot become the next account's draft with identical settings", async () => {
  await createRoot(async (dispose) => {
    const { context, setContext } = setup(),
      pending = deferred<string>(),
      inspect = vi.fn(async (text, rate) => view(text, rate));
    PlaybackEqualizer({ disabled: false });
    const props = state.equalizer!;
    const model = new EqualizerController(
      {
        scope: () => props.scope,
        disabled: () => false,
        read: () => pending.promise,
        inspect,
        commit: vi.fn(),
      },
      () => {},
    );
    const loading = model.load();
    setContext({ ...context(), owner: {} });
    pending.resolve(document("preceding owner"));
    await loading;
    expect(model.state.document).toBeNull();
    expect(inspect).not.toHaveBeenCalled();
    dispose();
  });
});
it("a preset application retires when the account changes with identical legacy DSP settings", async () => {
  await createRoot(async (dispose) => {
    const { context, setContext } = setup(),
      pending = deferred<string>(),
      commit = vi.fn();
    PlaybackPresets({ disabled: false });
    const model = createPresetLibrary({
      get value() {
        return state.presets!.value;
      },
      call: () => pending.promise,
      read: async () => "{}",
      commit,
    });
    await Promise.resolve();
    const applying = model.run(async () => ({ action: "profile", id: "flat" }), true);
    await Promise.resolve();
    setContext({ ...context(), owner: {} });
    pending.resolve(
      JSON.stringify({ version: 1, revision: 0, presets: [], profile: { version: 1 } }),
    );
    await applying;
    expect(commit).not.toHaveBeenCalled();
    dispose();
  });
});
it("unrelated telemetry keeps a pending preset application for the same owner", async () => {
  await createRoot(async (dispose) => {
    const { context, setContext } = setup(),
      pending = deferred<string>(),
      commit = vi.fn();
    PlaybackPresets({ disabled: false });
    const model = createPresetLibrary({
      get value() {
        return state.presets!.value;
      },
      call: () => pending.promise,
      read: async () => "{}",
      commit,
    });
    try {
      await Promise.resolve();
      const applying = model.run(async () => ({ action: "profile", id: "flat" }), true);
      await Promise.resolve();
      setContext({ ...context(), telemetry: 1 });
      pending.resolve(
        JSON.stringify({ version: 1, revision: 0, presets: [], profile: { version: 1 } }),
      );
      await applying;
      expect(commit).toHaveBeenCalledOnce();
    } finally {
      dispose();
    }
  });
});
it("a complete-profile replacement retires a preset reply even when legacy DSP controls stay equal", async () => {
  await createRoot(async (dispose) => {
    const { context, setContext } = setup(),
      pending = deferred<string>(),
      commit = vi.fn();
    PlaybackPresets({ disabled: false });
    const model = createPresetLibrary({
      get value() {
        return state.presets!.value;
      },
      call: () => pending.promise,
      read: async () => "{}",
      commit,
    });
    try {
      await Promise.resolve();
      const applying = model.run(async () => ({ action: "profile", id: "flat" }), true);
      await Promise.resolve();
      setContext({ ...context(), revision: 1 });
      pending.resolve(
        JSON.stringify({ version: 1, revision: 0, presets: [], profile: { version: 1 } }),
      );
      await applying;
      expect(commit).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });
});
