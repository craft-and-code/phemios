import { createSignal, onMount, onCleanup } from "solid-js";
import { expect, waitFor, within, fireEvent, userEvent } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { AudioScene } from "../../../src/components/AudioScene";
const meta = {
  title: "Media/AudioScene",
  component: AudioScene,
  args: { scene: "sphere", playing: false, levels: [0.3, 0.7, 0.2, 0.6] },
  render: (args) => (
    <div class="component-scene">
      <AudioScene {...args} />
    </div>
  ),
  parameters: {
    docs: {
      description: {
        component:
          "Real resident 3D renderer with fictional levels. Pointer orbit is available; no PCM transport is created.",
      },
    },
  },
} satisfies Meta<typeof AudioScene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Waves: Story = { args: { scene: "waves", playing: true } };
export const Landscape: Story = { args: { scene: "landscape", playing: true } };
export const Floating: Story = { args: { scene: "floating", playing: true } };

export const TelevisionSteadySignal: Story = {
  render: (args) => {
    const [state, setState] = createSignal({
      playing: true,
      levels: [0.3, 0.3, 0.3, 0.3],
      sequence: 0,
    });
    onMount(() => {
      const timer = window.setInterval(
        () => setState((value) => ({ ...value, sequence: value.sequence + 1 })),
        16,
      );
      onCleanup(() => window.clearInterval(timer));
    });
    return (
      <>
        <output aria-label="Media updates">{state().sequence}</output>
        <div class="component-scene">
          <AudioScene
            {...args}
            scene="floating"
            playing={state().playing}
            levels={state().levels}
            background
          />
        </div>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = canvasElement.querySelector("canvas")!;
    await waitFor(() => expect(canvas.width).toBeGreaterThan(100));
    const signature = () => {
      const bytes = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
      let hash = 0;
      for (let index = 0; index < bytes.length; index += 31)
        hash = (Math.imul(hash, 31) + bytes[index]!) | 0;
      return hash;
    };
    await waitFor(() =>
      expect(
        Number(within(canvasElement).getByLabelText("Media updates").textContent),
      ).toBeGreaterThan(10),
    );
    const first = signature();
    await waitFor(() => expect(signature()).not.toBe(first), { timeout: 2000 });
    canvasElement.dataset.tvSceneClockChecked = "passed";
  },
};

export const SharedManualOrbit: Story = {
  render: (args) => {
    const [orientation, setOrientation] = createSignal<readonly [number, number]>([0, 0]);
    return (
      <div
        data-orbit-yaw={orientation()[0]}
        data-orbit-pitch={orientation()[1]}
        style={{
          display: "grid",
          "grid-template-columns": "repeat(2, minmax(0, 1fr))",
          gap: "24px",
        }}
      >
        <section aria-label="Mac scene">
          <h3>Mac</h3>
          <div class="component-scene playback-visuals" style={{ height: "360px" }}>
            <AudioScene
              {...args}
              scene="floating"
              playing={false}
              orientation={orientation()}
              onOrientation={setOrientation}
            />
          </div>
        </section>
        <section aria-label="TV scene">
          <h3>TV</h3>
          <div class="component-scene playback-visuals" style={{ height: "360px" }}>
            <AudioScene
              {...args}
              scene="floating"
              playing={false}
              orientation={orientation()}
              onOrientation={setOrientation}
              background
            />
          </div>
        </section>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const mac = c.getByLabelText("Mac scene").querySelector("canvas")!,
      tv = c.getByLabelText("TV scene").querySelector("canvas")!;
    await waitFor(() => {
      expect(tv.width).toBe(Math.round(tv.clientWidth * Math.min(2, window.devicePixelRatio)));
      expect(mac.width).toBe(tv.width);
      expect(mac.height).toBe(tv.height);
    });
    const pixels = (canvas: HTMLCanvasElement) =>
      canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    // Compare visible geometry with a small antialiasing tolerance, not an exact GPU pixel hash.
    const difference = (first: Uint8ClampedArray, second: Uint8ClampedArray) => {
      let changed = 0,
        visible = 0;
      for (let index = 3; index < first.length; index += 4) {
        changed += Math.abs(first[index]! - second[index]!);
        visible += Math.max(first[index]!, second[index]!);
      }
      return changed / Math.max(1, visible);
    };
    await userEvent.click(mac);
    await userEvent.keyboard("{Home}");
    await waitFor(() => expect(difference(pixels(tv), pixels(mac))).toBeLessThan(0.02));
    const before = pixels(tv),
      beforeMac = pixels(mac),
      bounds = mac.getBoundingClientRect();
    await fireEvent.pointerDown(mac, {
      button: 0,
      pointerId: 1,
      clientX: bounds.x + 50,
      clientY: bounds.y + 50,
    });
    await fireEvent.pointerMove(mac, {
      pointerId: 1,
      clientX: bounds.x + 130,
      clientY: bounds.y + 100,
    });
    await fireEvent.pointerUp(mac, { pointerId: 1 });
    await waitFor(() => {
      expect(difference(pixels(tv), before), "TV follows the pointer drag").toBeGreaterThan(0.1);
      expect(difference(pixels(mac), beforeMac), "Mac follows the pointer drag").toBeGreaterThan(
        0.1,
      );
      expect(difference(pixels(tv), pixels(mac)), "Both cameras match after drag").toBeLessThan(
        0.02,
      );
    });
    const dragged = pixels(tv);
    await userEvent.click(mac);
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => {
      expect(difference(pixels(tv), dragged), "Arrow key rotates the TV camera").toBeGreaterThan(
        0.02,
      );
      expect(
        difference(pixels(tv), pixels(mac)),
        "Both cameras match after keyboard orbit",
      ).toBeLessThan(0.02);
    });
    const keyboardOrbit = pixels(tv);
    await userEvent.keyboard("{Home}");
    await waitFor(() => {
      const angles = canvasElement.querySelector<HTMLElement>("[data-orbit-yaw]")!;
      expect(angles.dataset.orbitYaw).toBe("0");
      expect(angles.dataset.orbitPitch).toBe("0");
      expect(
        difference(pixels(tv), keyboardOrbit),
        "Home redraws the reset camera",
      ).toBeGreaterThan(0.1);
      expect(difference(pixels(tv), pixels(mac)), "Both cameras match after reset").toBeLessThan(
        0.02,
      );
    });
    canvasElement.dataset.sharedOrbitChecked = "passed";
  },
};
