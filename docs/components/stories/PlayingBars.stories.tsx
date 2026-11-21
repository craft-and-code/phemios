import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { PlayingBarsView } from "../../../src/components/PlayingBarsView";

const meta = {
  title: "Media/PlayingBars",
  component: PlayingBarsView,
  args: { reference: "track:example", playing: true, level: 0 },
} satisfies Meta<typeof PlayingBarsView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const MeasuredSignalAndPause: Story = {
  render: () => {
    const [level, setLevel] = createSignal(0),
      [playing, setPlaying] = createSignal(true),
      [reference, setReference] = createSignal("track:example");
    return (
      <section>
        <p>Measured-level fixture · no audio playback</p>
        <PlayingBarsView reference={reference()} playing={playing()} level={level()} />
        <button onClick={() => setLevel(0.8)}>Signal</button>
        <button onClick={() => setPlaying(false)}>Pause</button>
        <button onClick={() => setLevel(0.2)}>Quiet signal</button>
        <button
          onClick={() => {
            setReference("track:next");
            setLevel(0);
            setPlaying(true);
          }}
        >
          New track
        </button>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      bars = canvas.getByRole("img", { name: "Niveau audio de la piste en lecture" });
    const heights = () =>
      Array.from(bars.children).map((child) =>
        Number.parseFloat((child as HTMLElement).style.height),
      );
    expect(heights()).toEqual([3, 3, 3, 3]);
    await userEvent.click(canvas.getByRole("button", { name: "Signal" }));
    expect(heights().every((height) => height > 3)).toBe(true);
    expect(new Set(heights()).size).toBeGreaterThan(1);
    await userEvent.click(canvas.getByRole("button", { name: "Pause" }));
    expect(canvas.getByRole("img", { name: "Indicateur audio en pause" })).toBe(bars);
    expect(heights()).toEqual([2, 2, 2, 2]);
    await userEvent.click(canvas.getByRole("button", { name: "Quiet signal" }));
    expect(heights()).toEqual([2, 2, 2, 2]);
    await userEvent.click(canvas.getByRole("button", { name: "New track" }));
    expect(canvas.getByRole("img", { name: "Niveau audio de la piste en lecture" })).toBe(bars);
    expect(heights()).toEqual([3, 3, 3, 3]);
  },
};
