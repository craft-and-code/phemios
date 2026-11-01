import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { watchEqualizerValues, watchRoomPreview } from "../../packages/ui/equalizer-lifecycle";
it("an internal busy update does not cancel a drag on the same channel", async () => {
  await createRoot(async (dispose) => {
    const [props, setProps] = createSignal({ channel: 0, busy: false });
    const cancel = vi.fn();
    watchEqualizerValues([() => props().channel], cancel);
    await Promise.resolve();
    setProps({ channel: 0, busy: true });
    await Promise.resolve();
    expect(cancel).not.toHaveBeenCalled();
    setProps({ channel: 1, busy: true });
    await Promise.resolve();
    expect(cancel).toHaveBeenCalledTimes(1);
    dispose();
  });
});
it("equal owner values keep the draft but owner or availability changes retire it", async () => {
  await createRoot(async (dispose) => {
    const [props, setProps] = createSignal({ scope: "A", disabled: false, telemetry: 0 });
    const retire = vi.fn();
    watchEqualizerValues([() => props().scope, () => props().disabled], retire);
    await Promise.resolve();
    setProps({ scope: "A", disabled: false, telemetry: 1 });
    await Promise.resolve();
    expect(retire).not.toHaveBeenCalled();
    setProps({ scope: "B", disabled: false, telemetry: 1 });
    await Promise.resolve();
    expect(retire).toHaveBeenCalledTimes(1);
    setProps({ scope: "B", disabled: true, telemetry: 1 });
    await Promise.resolve();
    expect(retire).toHaveBeenCalledTimes(2);
    dispose();
  });
});

it("room previews retire when the clock changes even if the profile text stays identical", async () => {
  await createRoot(async (dispose) => {
    const [rate, setRate] = createSignal(48000),
      retire = vi.fn();
    watchRoomPreview({ document: () => "same", rate }, retire);
    await Promise.resolve();
    setRate(44100);
    await Promise.resolve();
    expect(retire).toHaveBeenCalledTimes(1);
    dispose();
  });
});
