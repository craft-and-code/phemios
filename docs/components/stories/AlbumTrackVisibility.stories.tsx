import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { createSignal } from "solid-js";
import { AlbumTrackCheckbox } from "../../../src/components/AlbumTrackCheckbox";
const meta = {
  title: "Actions/AlbumTrackVisibility",
  component: AlbumTrackCheckbox,
  args: { hidden: false, onToggle: () => {} },
} satisfies Meta<typeof AlbumTrackCheckbox>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Included: Story = {};
export const Hidden: Story = { args: { hidden: true } };
export const Saving: Story = { args: { hidden: true, disabled: true } };
export const Reversible: Story = {
  render: (args) => {
    const [hidden, setHidden] = createSignal(args.hidden);
    const [navigations, setNavigations] = createSignal(0);
    return (
      <section style={{ width: "650px", "max-width": "100%", padding: "24px" }}>
        <h2>Album · Example</h2>
        <ol class="track-list">
          <li class="track-row" classList={{ "track-row-album-hidden": hidden() }}>
            <div class="track-main-row">
              <div class="track-heading">
                <AlbumTrackCheckbox
                  hidden={hidden()}
                  title={args.title}
                  onToggle={() => setHidden(!hidden())}
                />
                <div class="track-heading-content">
                  <span class="track-number">1.</span>
                  <a
                    class="track-title"
                    title={args.title || "Example track"}
                    href="#/track/example"
                    onClick={(event) => {
                      event.preventDefault();
                      setNavigations((n) => n + 1);
                    }}
                  >
                    {args.title || "Example track"}
                  </a>
                  <small>4:32</small>
                  <div class="track-actions">
                    <button class="icon-button quiet" aria-label="Lire cette piste">
                      ▶
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </li>
        </ol>
        <p class="muted">La lecture directe du titre reste disponible.</p>
        <output aria-label="Navigations vers le titre">{navigations()}</output>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const inclusion = canvas.getByRole("checkbox", {
      name: /^Inclure/,
    });
    expect(inclusion).toBeChecked();
    expect(inclusion).toBeEnabled();
    expect(inclusion.getAttribute("title")).toMatch(/^Exclure /);
    const accessibleName = inclusion.getAttribute("aria-label");
    expect(accessibleName).toMatch(/^Inclure /);
    expect(inclusion.closest("label")).toHaveAttribute("title", inclusion.getAttribute("title"));
    expect(getComputedStyle(inclusion).appearance).toBe("none");
    expect(getComputedStyle(inclusion).backgroundColor).toBe("rgb(21, 25, 29)");
    const mark = inclusion.closest("label")!.querySelector(".album-track-checkbox-mark")!;
    expect(mark).not.toBeNull();
    expect(getComputedStyle(mark).visibility).toBe("visible");
    inclusion.scrollIntoView({ block: "center" });
    const label = inclusion.closest("label")!;
    await waitFor(() => {
      const target = label.getBoundingClientRect();
      const row = label.closest(".track-heading")!.getBoundingClientRect();
      expect(Math.abs(target.width - target.height)).toBeLessThan(1);
      expect(Math.abs(target.height - row.height)).toBeLessThan(1);
      expect(Math.abs(target.top - row.top)).toBeLessThan(1);
      expect(target.width).toBeLessThan(80);
    });
    const target = label.getBoundingClientRect();
    const link = canvas.getByRole("link");
    expect(link).toHaveAttribute("title", link.textContent);
    for (const [x, y] of [
      [target.left + 2, target.top + 2],
      [target.right - 2, target.bottom - 2],
    ]) {
      const corner = document.elementFromPoint(x!, y!);
      expect(corner?.closest("label")).toBe(label);
      const before = (inclusion as HTMLInputElement).checked;
      await userEvent.click(corner as Element);
      expect((inclusion as HTMLInputElement).checked).toBe(!before);
      expect(canvas.getByLabelText("Navigations vers le titre").textContent).toBe("0");
    }
    const box = inclusion.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    expect(hit?.closest(".album-track-include")).not.toBeNull();
    await userEvent.click(hit as Element);
    expect(inclusion).not.toBeChecked();
    expect(getComputedStyle(mark).visibility).toBe("hidden");
    expect(inclusion.getAttribute("title")).toMatch(/^Inclure /);
    expect(inclusion.getAttribute("aria-label")).toBe(accessibleName);
    expect(label.querySelector(".sr-only")).toHaveTextContent(accessibleName!);
    expect(label).toHaveAttribute("title", inclusion.getAttribute("title"));
    expect(getComputedStyle(inclusion).backgroundColor).toBe("rgb(21, 25, 29)");
    expect(canvas.getByRole("button", { name: "Lire cette piste" })).toBeEnabled();
    await userEvent.click(inclusion);
    expect(inclusion).toBeChecked();
    expect(canvas.getByLabelText("Navigations vers le titre").textContent).toBe("0");
    inclusion.focus();
    await userEvent.keyboard("[Space]");
    expect(inclusion).not.toBeChecked();
    expect(getComputedStyle(inclusion).outlineWidth).toBe("2px");
    expect(canvas.getByLabelText("Navigations vers le titre").textContent).toBe("0");
    await userEvent.click(canvas.getByRole("link"));
    expect(canvas.getByLabelText("Navigations vers le titre").textContent).toBe("1");
    canvasElement.dataset.albumVisibilityChecked = "passed";
  },
};

export const WrappedTitle: Story = {
  ...Reversible,
  args: {
    title:
      "A long track title that wraps across several lines on narrow displays without shrinking the checkbox hit target",
  },
};

export const EnglishActions: Story = {
  globals: { language: "en" },
  render: () => (
    <>
      <AlbumTrackCheckbox title="Original track" hidden={false} onToggle={() => {}} />
      <AlbumTrackCheckbox title="Original track" hidden onToggle={() => {}} />
    </>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const boxes = c.getAllByRole("checkbox", { name: "Include Original track in album playback" });
    expect(boxes).toHaveLength(2);
    expect(boxes[0]).toBeChecked();
    expect(boxes[0]).toHaveAttribute("title", "Exclude Original track from album playback");
    expect(boxes[0]!.closest("label")).toHaveAttribute(
      "title",
      "Exclude Original track from album playback",
    );
    expect(boxes[1]).not.toBeChecked();
    expect(boxes[1]).toHaveAttribute("title", "Include Original track in album playback");
    expect(boxes[1]!.closest("label")).toHaveAttribute(
      "title",
      "Include Original track in album playback",
    );
    canvasElement.dataset.albumActionsEnglishChecked = "passed";
  },
};
