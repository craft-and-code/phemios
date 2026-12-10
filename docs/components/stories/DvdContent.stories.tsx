import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, fn, userEvent, within } from "storybook/test";
import { t } from "../../../src/i18n";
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

/** A connected optical drive is ejectable even without a selected DVD or readable disc. */
export const EmptyDrive: Story = {
  args: { media: undefined },
  render: (args) => {
    const [ejections, setEjections] = createSignal(0);
    const [refreshes, setRefreshes] = createSignal(0);
    return (
      <section class="page result-page cd-page" style={{ "min-height": "640px" }}>
        <DvdHeader
          native
          busy={false}
          drive={{ id: "0000000000000003", name: "Optical drive", error: null, disc: null }}
          selected={false}
          onEject={() => setEjections((value) => value + 1)}
          onRefresh={() => setRefreshes((value) => value + 1)}
          onCancelRefresh={() => {}}
          onOpen={() => {}}
          onCd={() => {}}
        />
        <DvdContent {...args} />
        <output data-testid="maintenance-counts">
          {ejections()} / {refreshes()}
        </output>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const eject = c.getByRole("button", { name: "Éjecter le DVD" });
    const refresh = c.getByRole("button", { name: "Actualiser" });
    expect(eject).toBeEnabled();
    expect(refresh).toBeEnabled();
    expect(eject.getBoundingClientRect().right).toBeLessThan(refresh.getBoundingClientRect().left);
    await userEvent.click(eject);
    await userEvent.click(refresh);
    expect(c.getByTestId("maintenance-counts")).toHaveTextContent("1 / 1");
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.emptyOpticalDriveChecked = "passed";
  },
};

export const IndependentSources: Story = {
  render: () => {
    const sources = [
      {
        id: "00000000000000000000000000000001",
        name: "Lecteur 1 — CD audio",
        kind: "disc" as const,
        drive: "0000000000000001",
        ready: false,
      },
      {
        id: "00000000000000000000000000000002",
        name: "Lecteur 2 — Concert",
        kind: "disc" as const,
        drive: "0000000000000002",
        ready: true,
      },
      {
        id: "00000000000000000000000000000003",
        name: "Concert.iso",
        kind: "iso" as const,
        drive: null,
        ready: true,
      },
    ];
    const [selected, setSelected] = createSignal(sources[1]!.id);
    return (
      <section class="page result-page cd-page">
        <DvdContent
          media={undefined}
          busy={false}
          error=""
          sources={sources}
          selected={selected()}
          onSelect={setSelected}
          onCommand={() => {}}
          onPlay={() => {}}
        />
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText(t("SOURCE MUSICALE"))).toBeVisible();
    expect(canvas.getByRole("combobox", { name: t("Source DVD") })).toBeVisible();
    expect(canvasElement.querySelector(".dvd-disc-art b")).toHaveTextContent("DVD");
    const select = canvas.getByRole("combobox", { name: t("Source DVD") });
    await userEvent.click(select);
    await userEvent.click(within(document.body).getByRole("option", { name: "Concert.iso" }));
    expect(canvas.getByRole("heading", { name: t("Image ISO") })).toBeVisible();
    expect(canvas.getByRole("button", { name: /^Lecture$/ })).toBeEnabled();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.dvdSourcesChecked = "passed";
  },
};

export const StereoAdaptation: Story = {
  args: {
    media: {
      ...meta.args.media,
      audios: [{ id: 1, label: "Dolby Digital 5.1" }],
      audioFormat: { sampleRate: 48000, channelMask: 0x60f, decodedBits: 32, epoch: 2 },
      audioOutput: {
        sampleRate: 48000,
        channels: 2,
        deviceChannels: 2,
        bits: 24,
        stereoDownmix: true,
        sourceEpoch: 2,
      },
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText(/Mixage stéréo.*6.*2 canaux/)).toBeVisible();
    expect(c.getByText(/Sortie.*48 kHz.*2 canaux.*24 bits/)).toBeVisible();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.dvdOutputChecked = "passed";
  },
};
export const PreservedSurround: Story = {
  args: {
    media: {
      ...meta.args.media,
      audios: [{ id: 1, label: "Dolby Digital 5.1" }],
      audioFormat: { sampleRate: 48000, channelMask: 0x60f, decodedBits: 32, epoch: 2 },
      audioOutput: {
        sampleRate: 48000,
        channels: 6,
        deviceChannels: 6,
        bits: 24,
        stereoDownmix: false,
        sourceEpoch: 2,
      },
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText("Canaux d’origine conservés")).toBeVisible();
    expect(c.queryByText(/Mixage stéréo/)).toBeNull();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.dvdOutputChecked = "passed";
  },
};
