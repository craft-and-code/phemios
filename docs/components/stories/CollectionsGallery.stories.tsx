import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, For } from "solid-js";
import { expect, within, userEvent } from "storybook/test";
import { CollectionCardView } from "../../../src/components/CollectionCardView";
import { CatalogActions } from "../../../src/components/CatalogActions";
import { Icon } from "../../../src/components/Icon";
import { CollectionTitle } from "../../../src/components/CollectionTitle";
import { t } from "../../../src/i18n";
function Scene() {
  const [compact, setCompact] = createSignal(false),
    [selected, setSelected] = createSignal("");
  return (
    <div>
      <CatalogActions
        reverse={false}
        compact={compact()}
        onCompact={() => setCompact(true)}
        onGrid={() => setCompact(false)}
      />
      <div class="collection-cards" classList={{ "collection-cards-list": compact() }}>
        <For each={[1, 2, 3, 4]}>
          {(count) => (
            <CollectionCardView
              name={`Collection ${count}`}
              covers={Array.from({ length: count }, (_, n) => String(n))}
              renderCover={(ref) => (
                <div class="artwork">
                  <span>Horizons {ref}</span>
                </div>
              )}
              title={
                <div class="collection-name">
                  <CollectionTitle name={`Collection ${count}`}>
                    <span class="collection-kind">{count % 2 ? "Intelligente" : "Manuelle"}</span>
                  </CollectionTitle>
                  <span class="collection-duration">12 albums · 94 pistes · 7 h 18</span>
                  <div class="collection-name-actions">
                    <button class="icon-button collection-edit" aria-label={`Modifier ${count}`}>
                      <Icon name="edit" />
                    </button>
                    <button class="icon-button" aria-label={`Supprimer ${count}`}>
                      <Icon name="trash" />
                    </button>
                    <button class="icon-button" aria-label={`Ajouter ${count}`}>
                      <Icon name="plus" />
                    </button>
                    <button class="icon-button" aria-label={t("Lire {0}", `Collection ${count}`)}>
                      <Icon name="play" />
                    </button>
                  </div>
                </div>
              }
              onOpen={() => setSelected(String(count))}
            />
          )}
        </For>
      </div>
      <output aria-label="Selected collection">{selected()}</output>
    </div>
  );
}
const meta = {
  title: "Library/CollectionsGallery",
  component: Scene,
  render: () => <Scene />,
} satisfies Meta<typeof Scene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Switching: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(canvasElement.querySelectorAll(".collection-card")).toHaveLength(4);
    for (const mosaic of canvasElement.querySelectorAll(".collection-mosaic")) {
      const box = mosaic.getBoundingClientRect();
      expect(Math.abs(box.width - box.height)).toBeLessThan(1);
      for (const cover of mosaic.children) {
        const rect = cover.getBoundingClientRect();
        expect(rect.right).toBeLessThanOrEqual(box.right + 1);
        expect(rect.bottom).toBeLessThanOrEqual(box.bottom + 1);
      }
    }
    for (const actions of canvasElement.querySelectorAll(".collection-name-actions")) {
      const boxes = [...actions.querySelectorAll("button")].map((el) => el.getBoundingClientRect());
      expect(boxes).toHaveLength(4);
      for (const box of boxes) {
        expect(Math.abs(box.width - boxes[0]!.width)).toBeLessThan(1);
        expect(Math.abs(box.height - boxes[0]!.height)).toBeLessThan(1);
        expect(Math.abs(box.top - boxes[0]!.top)).toBeLessThan(1);
      }
    }
    for (const actions of canvasElement.querySelectorAll(".collection-name-actions")) {
      const edit = actions.querySelector(".collection-edit")!.getBoundingClientRect();
      expect(Math.abs(edit.left - actions.getBoundingClientRect().left)).toBeLessThan(1);
    }
    await userEvent.click(c.getByRole("button", { name: t("Liste compacte") }));
    expect(c.getByRole("button", { name: t("Liste compacte") })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    for (const actions of canvasElement.querySelectorAll(".collection-name-actions")) {
      const boxes = [...actions.querySelectorAll("button")].map((el) => el.getBoundingClientRect());
      for (const box of boxes) expect(Math.abs(box.top - boxes[0]!.top)).toBeLessThan(1);
      const card = actions.closest(".collection-card")!.getBoundingClientRect();
      if (card.width > 480)
        for (const box of boxes)
          expect(
            Math.abs(box.top + box.height / 2 - card.top - (card.height - 20) / 2),
          ).toBeLessThan(2);
    }
    await userEvent.click(
      c.getByRole("button", { name: t("Voir les albums de {0}", "Collection 2") }),
    );
    expect(c.getByLabelText("Selected collection")).toHaveTextContent("2");
    await userEvent.click(c.getByRole("button", { name: t("Vue en grille") }));
    expect(c.getByRole("button", { name: t("Vue en grille") })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    canvasElement.dataset.collectionsGalleryChecked = "passed";
  },
};
export const Narrow: Story = {
  ...Switching,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
