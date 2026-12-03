import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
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
    onCommand: fn(),
  },
} satisfies Meta<typeof DvdContent>;
export default meta;
type Story = StoryObj<typeof meta>;
export const InteractiveMenu: Story = {
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement);
    expect(c.queryByRole("heading", { name: "Example concert" })).toBeNull();
    expect(c.getByRole("switch", { name: "Lecteur DVD" })).toHaveAttribute("aria-checked", "true");
    expect(c.queryByText("Lecteur DVD", { exact: true })).toBeNull();
    expect(c.getByRole("button", { name: "Éjecter le DVD" })).toBeDisabled();
    expect(c.getByRole("button", { name: "Actualiser" })).toBeDisabled();
    expect(c.queryByRole("button", { name: "Mettre en pause" })).toBeNull();
    expect(c.queryByRole("button", { name: "Arrêter" })).toBeNull();
    expect(c.queryByRole("group", { name: "Navigation dans les menus DVD" })).toBeNull();
    const menu = c.getByRole("button", { name: "Menu du DVD" });
    await userEvent.click(menu);
    expect(args.onCommand).toHaveBeenCalledWith({ kind: "menu" });
    for (const label of ["Titre DVD", "Chapitre", "Piste audio", "Sous-titres"])
      expect(c.getByRole("combobox", { name: label })).toBeEnabled();
    expect(menu.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
    canvasElement.dataset.dvdMenuChecked = "passed";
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
    canvasElement.dataset.dvdFormatChecked = "passed";
  },
};

export const LabeledControls: Story = {
  args: {
    media: {
      ...meta.args.media,
      name: "Movies",
      subtitles: [
        { id: -1, label: "Disable" },
        { id: 1, label: "Français" },
      ],
    },
  },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement);
    expect(c.queryByRole("heading", { name: "Movies" })).toBeNull();
    for (const name of ["Titre DVD", "Chapitre", "Piste audio", "Sous-titres"]) {
      const choice = c.getByRole("combobox", { name });
      const label = choice.closest("label");
      expect(label).not.toBeNull();
      const text = within(label!).getByText(name, { exact: true });
      expect(text).toBeVisible();
      const caption = text.getBoundingClientRect(),
        control = choice.getBoundingClientRect();
      expect(control.top - caption.bottom).toBeGreaterThanOrEqual(4);
      expect(control.top - caption.bottom).toBeLessThanOrEqual(12);
    }
    const subtitle = c.getByRole("combobox", { name: "Sous-titres" });
    expect(subtitle).toHaveTextContent("Aucun sous-titre");
    await userEvent.click(c.getByText("Sous-titres", { exact: true }));
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole("option", { name: "Français" }));
    expect(args.onCommand).toHaveBeenCalledWith({ kind: "subtitle", id: 1 });
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.dvdLabelsChecked = "passed";
  },
};
