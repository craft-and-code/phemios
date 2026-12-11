import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import landscape from "../../../public/demo/landscape.svg";
import { ArtistSlideshow } from "../../../src/components/ArtistSlideshow";

function Example(props: { durationMs?: number }) {
  const [open, setOpen] = createSignal(false);
  const slides = [
    { id: "cover", title: "Pochette", url: landscape },
    {
      id: "disc",
      title: "Photo du CD",
      load: async () => ({
        kind: "image" as const,
        url: landscape,
        imageFacts: { format: "svg", bytes: 573_000 },
      }),
    },
    { id: "booklet", title: "Livret scanné", url: landscape },
  ];
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Diaporama
      </button>
      <Show when={open()}>
        <ArtistSlideshow
          title="Horizons"
          slides={slides}
          durationMs={props.durationMs ?? 3500}
          onClose={() => setOpen(false)}
        />
      </Show>
    </>
  );
}

const meta = { title: "Catalog/ArtistSlideshow", component: Example } satisfies Meta<
  typeof Example
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Navigate: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Diaporama" }));
    const body = within(canvasElement.ownerDocument.body),
      dialog = body.getByRole("dialog");
    const gallery = within(dialog);
    const heading = gallery.getByRole("heading"),
      close = gallery.getByRole("button", { name: "Fermer" }),
      closeRect = close.getBoundingClientRect(),
      closeStyle = getComputedStyle(close);
    expect(heading).toHaveFocus();
    expect(closeStyle.borderTopWidth).toBe("0px");
    expect(closeStyle.boxShadow).toBe("none");
    expect(closeRect.width).toBeLessThan(36);
    expect(closeRect.height).toBeCloseTo(closeRect.width, 0);
    await userEvent.tab();
    expect(close).toHaveFocus();
    expect(gallery.getByRole("img", { name: "Pochette" })).toBeVisible();
    await userEvent.keyboard("{ArrowRight}");
    expect(await gallery.findByRole("img", { name: "Photo du CD" })).toBeVisible();
    const imageFacts = await gallery.findByText(/px · SVG · 573 Ko/);
    const facts = imageFacts.getBoundingClientRect();
    const controls = close.ownerDocument
      .querySelector(".artist-slide-controls")!
      .getBoundingClientRect();
    const caption = imageFacts.parentElement!.getBoundingClientRect();
    expect(Math.abs(caption.right - facts.right)).toBeLessThan(1);
    if (caption.width > 600)
      expect(
        Math.abs(controls.top + controls.height / 2 - facts.top - facts.height / 2),
      ).toBeLessThan(1);
    await userEvent.click(gallery.getByRole("button", { name: "Livret scanné" }));
    expect(gallery.getByRole("img", { name: "Livret scanné" })).toBeVisible();
    expect(gallery.queryByText(/573 Ko/)).toBeNull();
    expect(dialog.getBoundingClientRect().width).toBeCloseTo(
      canvasElement.ownerDocument.documentElement.clientWidth,
      0,
    );
    const stage = dialog.querySelector(".artist-slide-stage")!;
    const view = canvasElement.ownerDocument.defaultView!;
    expect(stage.getBoundingClientRect().height).toBeGreaterThan(
      Math.min(view.innerHeight * 0.6, view.innerHeight - 190),
    );
    expect(getComputedStyle(dialog).backdropFilter).toBe("blur(14px)");
    dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(body.queryByRole("dialog")).toBeNull();
    canvasElement.dataset.slideshowChecked = "passed";
  },
};

export const Escape: Story = {
  play: async ({ canvasElement }) => {
    const launcher = within(canvasElement).getByRole("button", { name: "Diaporama" });
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(launcher);
    const dialog = body.getByRole("dialog");
    const target = within(dialog).getByRole("heading");
    const press = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    const release = new KeyboardEvent("keyup", { key: "Escape", bubbles: true, cancelable: true });
    target.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    expect(dialog).toBeVisible();
    target.dispatchEvent(release);
    expect(release.defaultPrevented).toBe(true);
    expect(body.queryByRole("dialog")).toBeNull();
    expect(launcher).toHaveFocus();
    canvasElement.dataset.slideshowEscapeChecked = "passed";
  },
};

export const Panel: Story = {};

export const AutomaticAdvance: Story = {
  args: { durationMs: 1000 },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Diaporama" }));
    const gallery = within(within(canvasElement.ownerDocument.body).getByRole("dialog"));
    const cover = gallery.getByRole<HTMLImageElement>("img", { name: "Pochette" });
    await waitFor(() => expect(cover.naturalWidth).toBeGreaterThan(0));
    await userEvent.click(gallery.getByRole("button", { name: "Lancer le diaporama" }));
    expect(cover).toBeVisible();
    await waitFor(() => expect(gallery.getByRole("img", { name: "Photo du CD" })).toBeVisible(), {
      timeout: 2500,
    });
    await userEvent.click(gallery.getByRole("button", { name: "Mettre le diaporama en pause" }));
    expect(gallery.getByRole("button", { name: "Lancer le diaporama" })).toBeVisible();
    canvasElement.dataset.slideshowTimingChecked = "passed";
  },
};
