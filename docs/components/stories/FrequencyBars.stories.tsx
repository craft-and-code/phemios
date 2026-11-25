import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, onMount, onCleanup } from "solid-js";
import { expect, userEvent, within, waitFor } from "storybook/test";
import "../../../src/components/PresentationDialog.css";
import { FrequencyBars } from "../../../src/components/FrequencyBars";
const meta = {
  title: "Media/FrequencyBars",
  component: FrequencyBars,
  args: {
    levels: Array.from({ length: 24 }, (_, i) => 0.12 + (i % 7) / 9),
    frequencies: Array.from({ length: 24 }, (_, i) => 31.5 * 2 ** (i / 2.4)),
    rate: 44100,
    style: "gradient",
    position: 10,
    reference: "fixture:track",
    playing: true,
  },
  render: (args) => (
    <div class="component-scene">
      <FrequencyBars {...args} />
    </div>
  ),
  parameters: {
    docs: {
      description: {
        component:
          "Real 24-band presentation. The levels are deterministic fictional values, not captured audio.",
      },
    },
  },
} satisfies Meta<typeof FrequencyBars>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Terminal: Story = { args: { style: "terminal" } };
export const Paused: Story = { args: { playing: false, style: "terminal" } };

export const QuietBands: Story = {
  args: { style: "terminal" },
  render: (args) => {
    const [level, setLevel] = createSignal(0.01),
      [position, setPosition] = createSignal(0);
    return (
      <>
        <div class="component-scene">
          <FrequencyBars {...args} levels={Array(24).fill(level())} position={position()} />
        </div>
        <button
          onClick={() => {
            setLevel(0.7);
            setPosition(100);
          }}
        >
          Signal
        </button>
        <button
          onClick={() => {
            setLevel(0);
            setPosition(200);
          }}
        >
          Silence
        </button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(canvasElement.querySelectorAll(".terminal-band i.lit")).toHaveLength(0);
    expect(canvasElement.querySelectorAll(".terminal-band i.peak")).toHaveLength(0);
    await userEvent.click(c.getByRole("button", { name: "Signal" }));
    expect(canvasElement.querySelectorAll(".terminal-band i.lit").length).toBeGreaterThan(0);
    expect(canvasElement.querySelectorAll(".terminal-band i.peak").length).toBeGreaterThan(0);
    await userEvent.click(c.getByRole("button", { name: "Silence" }));
    expect(canvasElement.querySelectorAll(".terminal-band i.lit")).toHaveLength(0);
    expect(canvasElement.querySelectorAll(".terminal-band i.peak")).toHaveLength(0);
  },
};

export const FallingCrests: Story = {
  render: (args) => {
    const [level, setLevel] = createSignal(0.85);
    return (
      <>
        <div class="component-scene">
          <FrequencyBars {...args} levels={Array(24).fill(level())} />
        </div>
        <button onClick={() => setLevel(0.05)}>Quiet</button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const crest = canvasElement.querySelector<HTMLElement>(".frequency-crest")!;
    await waitFor(() => expect(Number.parseFloat(crest.style.bottom)).toBeGreaterThanOrEqual(85));
    expect(getComputedStyle(crest).backgroundColor).toBe("rgb(255, 255, 255)");
    await userEvent.click(c.getByRole("button", { name: "Quiet" }));
    await waitFor(() => expect(Number.parseFloat(crest.style.bottom)).toBeLessThan(80));
    await waitFor(() => expect(crest.style.opacity).toBe("0"), { timeout: 2500 });
  },
};

export const TelevisionLiveSamples: Story = {
  render: (args) => {
    const [state, setState] = createSignal({
      levels: Array(24).fill(0.85),
      position: 0,
      playing: true,
    });
    onMount(() => {
      const clock = window.setInterval(
        () => setState((value) => ({ ...value, position: value.position + 16 })),
        16,
      );
      onCleanup(() => window.clearInterval(clock));
    });
    return (
      <>
        <div class="playback-page is-television">
          <div class="component-scene" style={{ width: "100%" }}>
            <FrequencyBars
              {...args}
              levels={state().levels}
              position={state().position}
              playing={state().playing}
              background
            />
          </div>
        </div>
        <button
          onClick={() =>
            setState((value) => ({
              ...value,
              levels: Array.from({ length: 24 }, (_, index) => 0.05 + index * 0.01),
            }))
          }
        >
          Signal plus bas
        </button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const crests = [...canvasElement.querySelectorAll<HTMLElement>(".frequency-crest")];
    await waitFor(() => expect(parseFloat(crests[0]!.style.bottom)).toBeGreaterThanOrEqual(85));
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Signal plus bas" }));
    const bars = [...canvasElement.querySelectorAll<HTMLElement>(".frequency-bar")];
    bars.forEach((bar, index) => {
      expect(bar.getBoundingClientRect().height / bar.offsetHeight).toBeCloseTo(
        0.05 + index * 0.01,
        2,
      );
      const white = crests[index]!.getBoundingClientRect();
      expect((white.top + white.bottom) / 2).toBeLessThanOrEqual(
        bar.getBoundingClientRect().top + 1,
      );
    });
    await waitFor(() => expect(crests.every((crest) => crest.style.opacity === "0")).toBe(true), {
      timeout: 3000,
    });
    canvasElement.dataset.tvSpectrumChecked = "passed";
  },
};
