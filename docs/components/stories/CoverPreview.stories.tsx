import { createMemo, createSignal, onCleanup, onMount, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, fireEvent, userEvent, within } from "storybook/test";
import { fileSize } from "../../../src/library/detail-format";
import { CoverPreviewView } from "../../../src/components/CoverPreviewView";
import { ArtistSlideshow } from "../../../src/components/ArtistSlideshow";
const title =
  "A fictional album with a deliberately very long title that extends far beyond the width of its portrait cover and must never displace it towards one side of the preview";
const image = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="480"><rect width="320" height="480" fill="#304547"/><circle cx="160" cy="210" r="110" fill="#a4b556"/><text x="160" y="380" text-anchor="middle" fill="white" font-size="32">FICTIONAL</text></svg>')}`;
const meta = {
  title: "Media/CoverPreview",
  component: CoverPreviewView,
  args: {
    title,
    image,
    imageFacts: { format: "svg", bytes: 420 },
    fallback: (
      <div class="artwork" role="img" aria-label="Fictional fallback">
        No resident cover
      </div>
    ),
    onClose: () => {},
  },
  render: (args) => {
    const [open, setOpen] = createSignal(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Agrandir la pochette</button>
        <Show when={open()}>
          <CoverPreviewView {...args} onClose={() => setOpen(false)} />
        </Show>
      </>
    );
  },
} satisfies Meta<typeof CoverPreviewView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const LongTitle: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      trigger = canvas.getByRole("button", { name: "Agrandir la pochette" });
    await userEvent.click(trigger);
    const page = within(canvasElement.ownerDocument.body);
    const dialog = page.getByRole("dialog"),
      heading = within(dialog).getByRole("heading"),
      cover = within(dialog).getByRole("img");
    expect(heading).toHaveFocus();
    const frame = dialog.getBoundingClientRect(),
      artwork = cover.getBoundingClientRect();
    expect(frame.width).toBeCloseTo(canvasElement.ownerDocument.documentElement.clientWidth, 0);
    expect(frame.top).toBe(0);
    expect(getComputedStyle(dialog).backdropFilter).toBe("blur(14px)");
    expect(getComputedStyle(cover).objectFit).toBe("contain");
    expect(Math.abs(frame.left + frame.width / 2 - artwork.left - artwork.width / 2)).toBeLessThan(
      1,
    );
    expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
    const details = await within(dialog).findByText("320 × 480 px · SVG · 420 o");
    const box = details.getBoundingClientRect();
    expect(Math.abs(frame.left + frame.width / 2 - box.left - box.width / 2)).toBeLessThan(1);
    expect(box.top).toBeGreaterThanOrEqual(cover.getBoundingClientRect().bottom);
    const close = within(dialog).getByRole("button", { name: "Fermer la pochette" });
    expect(close.getBoundingClientRect().width).toBe(28);
    await userEvent.click(close);
    expect(page.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
    canvasElement.dataset.coverDetailsChecked = "passed";
  },
};
export const MissingCover: Story = {
  args: { image: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      trigger = canvas.getByRole("button", { name: "Agrandir la pochette" });
    await userEvent.click(trigger);
    const page = within(canvasElement.ownerDocument.body);
    const dialog = page.getByRole("dialog"),
      frame = dialog.getBoundingClientRect(),
      cover = within(dialog).getByRole("img").getBoundingClientRect();
    expect(Math.abs(frame.left + frame.width / 2 - cover.left - cover.width / 2)).toBeLessThan(1);
    await fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(page.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
  },
};

const squareCover = (size: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" fill="#304547"/></svg>`;

const loadSquare = (size: number) => async () => {
  const file = new Blob([squareCover(size)], { type: "image/svg+xml" });
  const url = URL.createObjectURL(file);
  return {
    kind: "image" as const,
    url,
    imageFacts: { format: "svg", bytes: file.size },
    dispose: () => URL.revokeObjectURL(url),
  };
};

export const Original: Story = {
  args: {
    title: "Pochette fictive",
    image: `data:image/svg+xml,${encodeURIComponent(squareCover(500))}`,
    imageFacts: { format: "svg", bytes: 42 },
    loadImage: loadSquare(1500),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Agrandir la pochette" }),
    );
    const dialog = within(within(canvasElement.ownerDocument.body).getByRole("dialog"));
    const bytes = new TextEncoder().encode(squareCover(1500)).byteLength;
    expect(await dialog.findByText(`1500 × 1500 px · SVG · ${fileSize(bytes)}`)).toBeVisible();
    expect(dialog.queryByText(/500 × 500|42 o/)).toBeNull();
    expect(dialog.getByRole<HTMLImageElement>("img").naturalWidth).toBe(1500);
    canvasElement.dataset.originalCoverChecked = "passed";
  },
};

export const OriginalUnavailable: Story = {
  args: {
    ...Original.args,
    loadImage: async () => {
      throw Error("Fictional unavailable original");
    },
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Agrandir la pochette" }),
    );
    const dialog = within(within(canvasElement.ownerDocument.body).getByRole("dialog"));
    expect(await dialog.findByText("Cette image ne peut pas être affichée.")).toBeVisible();
    expect(dialog.queryByRole("img")).toBeNull();
    expect(dialog.queryByText(/500 × 500|42 o/)).toBeNull();
    canvasElement.dataset.originalUnavailableChecked = "passed";
  },
};

export const ReplacedOriginal: Story = {
  render: () => {
    const [open, setOpen] = createSignal(false);
    const [size, setSize] = createSignal(1500);
    const slides = createMemo(() => [
      {
        id: "cover",
        title: "Pochette fictive",
        url: image,
        load: loadSquare(size()),
      },
    ]);
    const replace = (event: KeyboardEvent) => {
      if (event.key === "r") setSize(1100);
    };
    onMount(() => window.addEventListener("keydown", replace));
    onCleanup(() => window.removeEventListener("keydown", replace));
    return (
      <>
        <button onClick={() => setOpen(true)}>Agrandir la pochette</button>
        <Show when={open()}>
          <ArtistSlideshow
            cover
            title="Pochette fictive"
            slides={slides()}
            durationMs={0}
            onClose={() => setOpen(false)}
          />
        </Show>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Agrandir la pochette" }),
    );
    const dialog = within(within(canvasElement.ownerDocument.body).getByRole("dialog"));
    expect(await dialog.findByText(/1500 × 1500 px/)).toBeVisible();
    await userEvent.keyboard("r");
    expect(await dialog.findByText(/1100 × 1100 px/)).toBeVisible();
    expect(dialog.queryByText(/1500 × 1500 px/)).toBeNull();
    canvasElement.dataset.replacedOriginalChecked = "passed";
  },
};
