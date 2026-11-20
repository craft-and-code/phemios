import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { AirPlayDialog } from "../../../src/components/AirPlayDialog";
import { t } from "../../../src/i18n";

const receiver = { id: "coreaudio:tv", name: "Salon", default: false, airplay: true as const };
const meta = {
  title: "Media/AirPlay",
  component: AirPlayDialog,
  args: {
    outputs: [receiver, { id: "coreaudio:usb", name: "Studio", default: true }],
    device: "",
    pcm: true,
    busy: false,
    error: "",
    onChoose: () => {},
    onRefresh: () => {},
    onSettings: async () => {},
    onClose: () => {},
    onPresent: () => {},
  },
  render: (args) => {
    const [open, setOpen] = createSignal(true),
      [device, setDevice] = createSignal(args.device),
      [action, setAction] = createSignal("");
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          AirPlay
        </button>
        <Show when={open()}>
          <AirPlayDialog
            {...args}
            device={device()}
            onChoose={setDevice}
            onSettings={async (pane) => {
              setAction(pane);
            }}
            onPresent={args.onPresent ? () => setAction("playback") : undefined}
            onClose={() => setOpen(false)}
          />
        </Show>
        <output>{action()}</output>
      </>
    );
  },
} satisfies Meta<typeof AirPlayDialog>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playback: Story = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body),
      modal = page.getByRole("dialog", { name: "AirPlay" }),
      dialog = within(modal);
    const output = dialog.getByRole("button", { name: t("Utiliser {0}", "Salon") });
    expect(dialog.queryByRole("button", { name: t("Utiliser {0}", "Studio") })).toBeNull();
    expect(modal.scrollWidth).toBeLessThanOrEqual(modal.clientWidth + 1);
    await userEvent.click(output);
    expect(output).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(dialog.getByRole("button", { name: t("Ouvrir les réglages Son") }));
    expect(page.getByRole("status")).toHaveTextContent("sound");
    await userEvent.click(dialog.getByRole("button", { name: t("Présenter la vue Lecture") }));
    expect(page.queryByRole("dialog")).toBeNull();
    expect(page.getByRole("status")).toHaveTextContent("playback");
    await userEvent.click(page.getByRole("button", { name: "AirPlay" }));
  },
};
export const Exclusive: Story = { args: { pcm: false } };
export const AppleWeb: Story = {
  args: { systemPicker: true },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const modal = page.getByRole("dialog", { name: "AirPlay" });
    expect(within(modal).queryByRole("button", { name: t("Ouvrir les réglages Son") })).toBeNull();
    expect(modal.scrollWidth).toBeLessThanOrEqual(modal.clientWidth + 1);
    await userEvent.click(
      within(modal).getByRole("button", { name: t("Présenter la vue Lecture") }),
    );
    expect(page.queryByRole("dialog")).toBeNull();
    expect(page.getByRole("status")).toHaveTextContent("playback");
    await userEvent.click(page.getByRole("button", { name: "AirPlay" }));
  },
};

export const AlbumVideo: Story = {
  args: { presentationOnly: true },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const dialog = within(page.getByRole("dialog", { name: "AirPlay" }));
    expect(dialog.queryByRole("heading", { name: t("Diffuser le son") })).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: t("Présenter la vue Lecture") }));
    expect(page.getByRole("status")).toHaveTextContent("playback");
  },
};
