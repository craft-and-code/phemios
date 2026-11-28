import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { DvdHeader } from "../../../src/components/DvdHeader";
import { DvdContent } from "../../../src/components/DvdContent";
const meta = {
  title: "Sources/DvdContent",
  component: DvdContent,
  render: (args) => (
    <>
      <DvdHeader native busy={args.busy} onOpen={() => {}} onCd={() => {}} />
      <DvdContent {...args} />
    </>
  ),
  args: {
    media: {
      name: "Example concert",
      status: "playing",
      positionMs: 1000,
      durationMs: 120000,
      title: 1,
      titles: 2,
      chapter: 0,
      chapters: 3,
      audio: 1,
      subtitle: -1,
      audios: [
        { id: 1, label: "Stereo" },
        { id: 2, label: "Surround" },
      ],
      subtitles: [
        { id: -1, label: "Off" },
        { id: 1, label: "French" },
      ],
      error: "",
      audioFormat: { sampleRate: 96000, channelMask: 3, decodedBits: 32, epoch: 1 },
    },
    busy: false,
    error: "",
    onPause: () => {},
    onResume: () => {},
    onStop: () => {},
    onCommand: () => {},
  },
} satisfies Meta<typeof DvdContent>;
export default meta;
type Story = StoryObj<typeof meta>;
export const InteractiveMenu: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("heading", { name: "Example concert" })).toBeVisible();
    const heading = c.getByRole("heading", { name: "Lecteur DVD" });
    const headingStyle = getComputedStyle(heading);
    const toolbarStyle = getComputedStyle(heading.parentElement!);
    expect(headingStyle.letterSpacing).toBe(toolbarStyle.letterSpacing);
    expect(headingStyle.fontSize).toBe(toolbarStyle.fontSize);
    const next = c.getByRole("button", { name: "Droite" });
    await userEvent.click(next);
    expect(next.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};
export const Empty: Story = { args: { media: undefined } };
export const Pending: Story = { args: { busy: true } };
export const Failure: Story = { args: { error: "Disque DVD illisible." } };

export const Multichannel: Story = {
  args: {
    media: {
      ...meta.args.media,
      audioFormat: { sampleRate: 48000, channelMask: 63, decodedBits: 32, epoch: 2 },
    },
  },
  play: async ({ canvasElement }) => {
    expect(within(canvasElement).getByText(/48 kHz.*6 canaux/)).toBeVisible();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};
