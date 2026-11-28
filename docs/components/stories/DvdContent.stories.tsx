import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { DvdHeader } from "../../../src/components/DvdHeader";
import { DvdContent } from "../../../src/components/DvdContent";
const meta = {
  title: "Sources/DvdContent",
  component: DvdContent,
  render: (args) => (
    <section class="page result-page cd-page" style={{ "min-height": "640px" }}>
      <DvdHeader
        native
        onEject={() => {}}
        onRefresh={() => {}}
        onCancelRefresh={() => {}}
        busy={args.busy}
        selected={!!args.media}
        reading={["playing", "paused", "connecting"].includes(args.media?.status ?? "")}
        playing={["playing", "connecting"].includes(args.media?.status ?? "")}
        onOpen={() => {}}
        onCd={() => {}}
      />
      <DvdContent {...args} />
    </section>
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
    expect(c.getByRole("switch", { name: "Lecteur DVD" })).toHaveAttribute("aria-checked", "true");
    expect(c.queryByText("Lecteur DVD", { exact: true })).toBeNull();
    expect(c.getByRole("button", { name: "Éjecter le DVD" })).toBeDisabled();
    expect(c.getByRole("button", { name: "Actualiser" })).toBeDisabled();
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
