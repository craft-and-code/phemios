import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { ExcludedAlbumVideosView } from "../../../src/components/ExcludedAlbumVideosView";
const video = {
  id: "0123456789abcdef",
  selection_key: "fedcba9876543210",
  name: "01 Roads (Live at Roseland).mp4",
  bytes: 45000000,
  duration_ms: 305000,
};
const meta = {
  title: "Settings/ExcludedVideos",
  component: ExcludedAlbumVideosView,
  args: {
    connected: true,
    items: [{ reference: "release:ep", title: "Portishead — EP", items: [video] }],
    total: 1,
    offset: 0,
    pending: false,
    error: "",
    disabled: false,
    onRefresh: () => {},
    onOffset: () => {},
    onInclude: () => {},
  },
} satisfies Meta<typeof ExcludedAlbumVideosView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Manage: Story = {
  render: (args) => {
    const [items, setItems] = createSignal(args.items);
    const [saved, setSaved] = createSignal("");
    return (
      <>
        <ExcludedAlbumVideosView
          {...args}
          items={items()}
          onInclude={(ref, id) => {
            setSaved(`${ref}/${id}`);
            setItems([]);
          }}
        />
        <output aria-label="Vidéo réincluse">{saved()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const link = c.getByRole("link", { name: "Roads (Live at Roseland)" });
    expect(link).toHaveAttribute("href", "#/album/release%3Aep");
    const checkbox = c.getByRole("checkbox", {
      name: "Inclure Roads (Live at Roseland) dans la lecture de l’album",
    });
    expect(checkbox).not.toBeChecked();
    await waitFor(() => {
      const label = checkbox.closest("label")!.getBoundingClientRect();
      const title = link.getBoundingClientRect();
      expect(Math.abs(label.width - label.height)).toBeLessThan(1);
      expect(label.height).toBeGreaterThanOrEqual(title.height);
      expect(title.right).toBeLessThanOrEqual(canvasElement.getBoundingClientRect().right);
    });
    await userEvent.click(checkbox);
    expect(c.getByLabelText("Vidéo réincluse")).toHaveTextContent("release:ep/fedcba9876543210");
    expect(c.getByText("Aucune vidéo exclue dans cette bibliothèque.")).toBeVisible();
    canvasElement.dataset.excludedVideosChecked = "passed";
  },
};
export const LongNames: Story = {
  args: {
    items: [
      {
        reference: "release:ep",
        title: "An extended album title with additional edition and recording information",
        items: [
          {
            ...video,
            name: "01 A long excluded video title with performance and recording details that wraps on narrow layouts.mp4",
          },
        ],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const row = canvasElement.querySelector(".track-heading")!;
    await waitFor(() => {
      const box = row.getBoundingClientRect(),
        label = row.querySelector("label")!.getBoundingClientRect();
      expect(Math.abs(label.height - box.height)).toBeLessThan(1);
      expect(box.right).toBeLessThanOrEqual(canvasElement.getBoundingClientRect().right);
      expect(label.width).toBeLessThan(120);
    });
    canvasElement.dataset.excludedVideosChecked = "passed";
  },
};
export const Failure: Story = {
  args: { error: "Échec de la réinclusion — réessayez.", disabled: false },
};

export const Excluded: Story = {};
