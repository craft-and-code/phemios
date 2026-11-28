import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { DvdPlayerBarView } from "../../../src/components/DvdPlayerBarView";
const meta = {
  title: "Sources/DvdPlayerBar",
  component: DvdPlayerBarView,
  args: {
    media: {
      name: "Example concert",
      status: "playing",
      positionMs: 65000,
      durationMs: 120000,
      title: 1,
      titles: 2,
      chapter: 0,
      chapters: 3,
      audio: 1,
      subtitle: -1,
      audios: [],
      subtitles: [],
      error: "",
    },
    busy: false,
    error: "",
    volume: 0.5,
    unmutedVolume: 0.5,
    onPause: () => {},
    onResume: () => {},
    onStop: () => {},
    onSeek: () => {},
    onVolume: () => {},
  },
} satisfies Meta<typeof DvdPlayerBarView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playback: Story = {
  render: (args) => {
    const [playing, setPlaying] = createSignal(true),
      [volume, setVolume] = createSignal(args.volume);
    return (
      <DvdPlayerBarView
        {...args}
        media={{ ...args.media!, status: playing() ? "playing" : "paused" }}
        volume={volume()}
        onPause={() => setPlaying(false)}
        onResume={() => setPlaying(true)}
        onVolume={setVolume}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const before = c.getByRole("button", { name: "Mettre en pause" }).getBoundingClientRect();
    await userEvent.click(c.getByRole("button", { name: "Mettre en pause" }));
    const resume = c.getByRole("button", { name: "Reprendre le DVD" });
    expect(resume.getBoundingClientRect().x).toBeCloseTo(before.x, 0);
    expect(resume.getBoundingClientRect().y).toBeCloseTo(before.y, 0);
    expect(c.getByRole("slider", { name: "Position dans le DVD" })).toBeVisible();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    await userEvent.click(resume);
    expect(c.getByRole("button", { name: "Mettre en pause" })).toBeVisible();
  },
};
export const Pending: Story = { args: { busy: true } };
