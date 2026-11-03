import { CoverPlayView } from "../../../src/components/CoverPlayView";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { createSignal } from "solid-js";
import { AlbumBooklets } from "../../../src/components/AlbumBooklets";
const item = { id: "1234567890abcdef", name: "Digital Booklet.pdf", bytes: 1024 };
const meta = {
  title: "Actions/AlbumBooklets",
  component: AlbumBooklets,
  args: { items: [item], onOpen: () => {} },
  parameters: {
    docs: {
      description: {
        component:
          "Catalog-selected PDF actions. Native/account loading and OS handoff stay outside this presentation boundary.",
      },
    },
  },
} satisfies Meta<typeof AlbumBooklets>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Available: Story = {
  play: ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", {
      name: "Ouvrir le livret numérique : Digital Booklet.pdf",
    });
    expect(within(button).getByText("Digital Booklet")).toBeVisible();
    expect(within(button).getByText("PDF")).toBeVisible();
    canvasElement.dataset.bookletsChecked = "passed";
  },
};
export const Absent: Story = {
  args: { items: [] },
  play: ({ canvasElement }) => {
    expect(within(canvasElement).queryByRole("button")).toBeNull();
    expect(canvasElement.querySelector(".album-booklets")).toBeNull();
    canvasElement.dataset.bookletsChecked = "passed";
  },
};
export const Opening: Story = {
  args: { busy: item.id },
  play: ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", {
      name: "Ouvrir le livret numérique : Digital Booklet.pdf",
    });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(within(button).getByText("Digital Booklet")).toBeVisible();
    canvasElement.dataset.bookletsChecked = "passed";
  },
};
export const Failure: Story = {
  args: { error: "Le lecteur PDF est indisponible.", onRetry: () => {} },
};
export const ExplicitSelection: Story = {
  render: () => {
    const [selected, setSelected] = createSignal("");
    return (
      <>
        <AlbumBooklets
          items={[item, { ...item, id: "abcdef1234567890", name: "Digital Booklet - Bonus.pdf" }]}
          onOpen={(item) => setSelected(item.id)}
        />
        <output>{selected()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByText(item.id)).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Ouvrir le livret numérique : Digital Booklet.pdf" }),
    );
    expect(canvas.getByText(item.id)).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", {
        name: "Ouvrir le livret numérique : Digital Booklet - Bonus.pdf",
      }),
    );
    expect(canvas.getByText("abcdef1234567890")).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.bookletsChecked = "passed";
  },
};

export const BesidePlay: Story = {
  render: (args) => (
    <div class="album-primary-actions">
      <CoverPlayView reference="release:fictional" title="Horizons" onPlay={async () => {}} />
      <AlbumBooklets {...args} />
    </div>
  ),
  play: ({ canvasElement }) => {
    const play = canvasElement.querySelector("[data-play-reference]")!.getBoundingClientRect();
    const booklet = canvasElement.querySelector(".album-booklets")!.getBoundingClientRect();
    expect(booklet.left - play.right).toBeGreaterThanOrEqual(20);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.bookletsChecked = "passed";
  },
};
