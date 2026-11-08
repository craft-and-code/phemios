import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { MusicGroupPage } from "../../../src/components/MusicGroupPage";
import type { MusicGroup } from "../../../src/library/music-entity";
const meta = { title: "Library/MusicGroupPages", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function page(offset: number): MusicGroup {
  return {
    kind: "movements",
    offset,
    limit: 100,
    revision: "0123456789abcdef",
    total: 235,
    items: Array.from({ length: Math.min(100, 235 - offset) }, (_, i) => ({
      reference: `work:movement-${offset + i}`,
      title: `Movement ${offset + i + 1}`,
      detail: "Programme",
    })),
  };
}
export const AllMovements: Story = {
  render: () => (
    <section class="page music-entity-page">
      <MusicGroupPage
        group={page(0)}
        title="Mouvements"
        read={async (_kind, offset) => page(offset)}
      />
    </section>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getAllByRole("link")).toHaveLength(100);
    await userEvent.click(c.getByRole("button", { name: "Suivant" }));
    expect(c.getByRole("link", { name: "Movement 101" })).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Suivant" }));
    expect(c.getAllByRole("link")).toHaveLength(35);
    expect(c.getByRole("button", { name: "Suivant" })).toBeDisabled();
    canvasElement.dataset.musicPagesChecked = "passed";
  },
};
