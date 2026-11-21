import type { CollectionKindFilter } from "../../../src/library/collection-kind-filter";
import { CollectionManagerToolbar } from "../../../src/components/CollectionManagerToolbar";
import { DeleteCollectionView } from "../../../src/components/DeleteCollectionView";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, For } from "solid-js";
import { expect, within, userEvent } from "storybook/test";
import { CollectionCardView } from "../../../src/components/CollectionCardView";
import { Icon } from "../../../src/components/Icon";
import { CollectionCoverActionsView } from "../../../src/components/CollectionCoverActionsView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
import { CollectionTitle } from "../../../src/components/CollectionTitle";
import { PersonalArtwork } from "../../../src/components/PersonalArtwork";
import { t } from "../../../src/i18n";
function Scene() {
  const [compact, setCompact] = createSignal(false),
    [kind, setKind] = createSignal<CollectionKindFilter>("all"),
    [selected, setSelected] = createSignal(""),
    [action, setAction] = createSignal("");
  return (
    <div>
      <CollectionManagerToolbar
        kind={kind()}
        onKind={setKind}
        count={kind() === "all" ? 4 : 2}
        reverse={false}
        compact={compact()}
        editing={false}
        canCreate
        onReverse={() => {}}
        onCompact={() => setCompact(!compact())}
        onCreate={() => {}}
      />
      <div class="collection-cards" classList={{ "collection-cards-list": compact() }}>
        <For
          each={[1, 2, 3, 4].filter(
            (count) => kind() === "all" || (count % 2 ? "smart" : "manual") === kind(),
          )}
        >
          {(count) => {
            const [favourite, setFavourite] = createSignal(false);
            const [later, setLater] = createSignal(false);
            return (
              <CollectionCardView
                name={`Collection ${count}`}
                covers={Array.from({ length: count }, (_, n) => String(n))}
                renderCover={(ref) => (
                  <PersonalArtwork reference={ref} observe={() => {}}>
                    <div class="artwork real-art">
                      <img
                        alt=""
                        src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Crect width='64' height='64' fill='%232c755f'/%3E%3C/svg%3E"
                      />
                    </div>
                  </PersonalArtwork>
                )}
                coverActions={
                  <CollectionCoverActionsView
                    row={{
                      name: `Collection ${count}`,
                      favourite: favourite(),
                      listen_later: later(),
                    }}
                    reference={String(count)}
                    canMark
                    canPlay
                    onPlay={async () => {
                      setAction(`play-${count}`);
                    }}
                    onFavourite={async (next) => {
                      setFavourite(next);
                    }}
                    onListenLater={async () => {
                      setLater(!later());
                    }}
                    append={(className) => (
                      <QueueAppendView
                        reference={String(count)}
                        title={`Collection ${count}`}
                        class={className}
                        onAppend={async () => {
                          setAction(`append-${count}`);
                          return 1;
                        }}
                      />
                    )}
                  />
                }
                title={
                  <div class="collection-name">
                    <CollectionTitle name={`Collection ${count}`}>
                      <span class="collection-kind">{count % 2 ? "Intelligente" : "Manuelle"}</span>
                    </CollectionTitle>
                    <span class="collection-duration">12 albums · 94 pistes · 7 h 18</span>
                    <div class="collection-name-actions">
                      <button class="icon-button" aria-label={`Supprimer ${count}`}>
                        <Icon name="trash" />
                      </button>
                      <button class="icon-button collection-edit" aria-label={`Modifier ${count}`}>
                        <Icon name="edit" />
                      </button>
                    </div>
                  </div>
                }
                onOpen={() => setSelected(String(count))}
              />
            );
          }}
        </For>
      </div>
      <output aria-label="Selected collection">{selected()}</output>
      <output aria-label="Last action">{action()}</output>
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
function checkCovers(canvas: HTMLElement) {
  for (const mosaic of canvas.querySelectorAll(".collection-mosaic")) {
    const box = mosaic.getBoundingClientRect();
    expect(Math.abs(box.width - box.height)).toBeLessThan(1);
    for (const cover of mosaic.children) {
      const rect = cover.getBoundingClientRect();
      const image = cover.querySelector("img")!.getBoundingClientRect();
      expect(image.height).toBeGreaterThan(0);
      expect(Math.abs(image.height - rect.height)).toBeLessThan(1);
      expect(Math.abs(image.width - rect.width)).toBeLessThan(1);
      expect(rect.right).toBeLessThanOrEqual(box.right + 1);
      expect(rect.bottom).toBeLessThanOrEqual(box.bottom + 1);
    }
  }
}
export const Switching: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(canvasElement.querySelectorAll(".collection-card")).toHaveLength(4);
    checkCovers(canvasElement);
    for (const card of canvasElement.querySelectorAll(".collection-card")) {
      const buttons = Array.from(card.querySelectorAll(".collection-name-actions button"));
      const [trash, edit] = buttons.map((button) => button.getBoundingClientRect());
      expect(buttons).toHaveLength(2);
      expect(buttons[0]).toHaveAccessibleName(/^Supprimer /);
      expect(buttons[1]).toHaveAccessibleName(/^Modifier /);
      expect(Math.abs(trash!.height - edit!.height)).toBeLessThan(1);
      expect(Math.abs(trash!.top - edit!.top)).toBeLessThan(1);
      expect(edit!.left).toBeGreaterThan(trash!.right);
      expect(trash!.left).toBeGreaterThanOrEqual(
        card.querySelector(".collection-title")!.getBoundingClientRect().right,
      );
    }
    const mosaic = c.getByRole("button", { name: "Voir les albums de Collection 1" });
    const first = within(mosaic.parentElement!);
    const play = first.getByRole("button", { name: "Lire Collection 1" });
    const append = first.getByRole("button", { name: "Ajouter Collection 1 à la suite" });
    const later = first.getByRole("button", { name: "Ajouter Collection 1 à À écouter plus tard" });
    const favourite = first.getByRole("button", { name: "Ajouter Collection 1 aux favoris" });
    const checkCorners = () => {
      for (const action of [play, append, later, favourite]) {
        expect(getComputedStyle(action).borderRadius).toBe("5px");
      }
      const box = mosaic.getBoundingClientRect();
      const a = play.getBoundingClientRect(),
        b = append.getBoundingClientRect();
      const c = later.getBoundingClientRect(),
        d = favourite.getBoundingClientRect();
      // Small shelf covers use the shared responsive inset; all four corners stay symmetric.
      const inset = a.top - box.top;
      expect(inset).toBeGreaterThanOrEqual(2);
      expect(inset).toBeLessThanOrEqual(8);
      if (box.width >= 150) expect(inset).toBeCloseTo(8, 0);
      for (const gap of [
        box.right - a.right,
        box.right - b.right,
        c.left - box.left,
        d.left - box.left,
        a.top - box.top,
        c.top - box.top,
        box.bottom - b.bottom,
        box.bottom - d.bottom,
      ])
        expect(Math.abs(gap - inset)).toBeLessThan(1);
      expect(c.right).toBeLessThan(a.left);
      expect(d.right).toBeLessThan(b.left);
      expect(a.width).toBeCloseTo(b.width, 0);
      expect(a.width).toBeCloseTo(c.width, 0);
      expect(a.width).toBeCloseTo(d.width, 0);
    };
    checkCorners();
    if (matchMedia("(hover: hover)").matches) {
      expect(getComputedStyle(play).opacity).toBe("0");
      expect(getComputedStyle(play).pointerEvents).toBe("none");
    } else {
      expect(getComputedStyle(play).opacity).toBe("1");
    }
    play.focus();
    expect(getComputedStyle(play).opacity).toBe("1");
    await userEvent.keyboard("{Enter}");
    expect(c.getByLabelText("Last action")).toHaveTextContent("play-1");
    await userEvent.click(append);
    expect(c.getByLabelText("Last action")).toHaveTextContent("append-1");
    await userEvent.click(later);
    await userEvent.click(favourite);
    expect(later).toHaveAttribute("aria-pressed", "true");
    expect(favourite).toHaveAttribute("aria-pressed", "true");
    expect(c.getByLabelText("Selected collection")).toHaveTextContent("");
    await userEvent.click(c.getByRole("button", { name: t("Liste compacte") }));
    expect(c.getByRole("button", { name: t("Liste compacte") })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    checkCovers(canvasElement);
    checkCorners();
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
    await userEvent.click(c.getByRole("button", { name: t("Liste compacte") }));
    expect(c.getByRole("button", { name: t("Liste compacte") })).toHaveAttribute(
      "aria-pressed",
      "false",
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

export const DeleteConfirmation: Story = {
  render: () => {
    const [open, setOpen] = createSignal(false);
    const [deleted, setDeleted] = createSignal(false);
    return (
      <div class="collection-cards" style={{ width: "320px", "max-width": "100%" }}>
        <CollectionCardView
          name="Collection à supprimer"
          covers={[]}
          renderCover={() => undefined}
          onOpen={() => {}}
          title={
            <div class="collection-name">
              <CollectionTitle name="Collection à supprimer" />
              <span class="collection-duration">2 titres</span>
              <div class="collection-name-actions">
                <DeleteCollectionView
                  name="Collection à supprimer"
                  confirming={open()}
                  onOpen={() => setOpen(true)}
                  onCancel={() => setOpen(false)}
                  onConfirm={() => {
                    setDeleted(true);
                    setOpen(false);
                  }}
                />
                <button type="button" class="icon-button" aria-label="Modifier">
                  <Icon name="edit" />
                </button>
              </div>
            </div>
          }
        />
        <output aria-label="Suppression">{deleted() ? "Confirmée" : "En attente"}</output>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(document.body);
    const trigger = canvas.getByRole("button", {
      name: "Supprimer la collection Collection à supprimer",
    });
    const frame = () =>
      canvasElement.querySelector(".collection-card")!.getBoundingClientRect().toJSON();
    const before = frame();
    await userEvent.click(trigger);
    const dialog = page.getByRole("alertdialog");
    expect(dialog.matches(":modal")).toBe(true);
    expect(within(dialog).getByRole("button", { name: "Annuler" })).toHaveFocus();
    expect(frame()).toEqual(before);
    expect(canvas.getByLabelText("Suppression")).toHaveTextContent("En attente");
    dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(page.queryByRole("alertdialog")).toBeNull();
    expect(trigger).toHaveFocus();
    await userEvent.click(trigger);
    await userEvent.click(page.getByRole("button", { name: "Supprimer" }));
    expect(canvas.getByLabelText("Suppression")).toHaveTextContent("Confirmée");
    expect(frame()).toEqual(before);
    canvasElement.dataset.collectionDeleteChecked = "passed";
  },
};

export const FilterKinds: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const filter = c.getByRole("combobox", { name: "Type de collection" });
    const list = c.getByRole("button", { name: "Liste compacte" });
    const buttons = [
      ...canvasElement.querySelectorAll(".collection-manager-toolbar .catalog-actions button"),
    ];
    const positions = buttons.map((button) => button.getBoundingClientRect());
    expect(c.queryByRole("button", { name: "Vue en grille" })).toBeNull();
    expect(filter).toHaveTextContent("Tout");
    expect(filter.getBoundingClientRect().right).toBeLessThan(list.getBoundingClientRect().left);
    async function select(name: string) {
      await userEvent.click(filter);
      await userEvent.click(within(document.body).getByRole("option", { name }));
      expect([
        ...canvasElement.querySelectorAll(".collection-manager-toolbar .catalog-actions button"),
      ]).toEqual(buttons);
      for (const [index, button] of buttons.entries()) {
        const rect = button.getBoundingClientRect();
        expect(rect.left).toBeCloseTo(positions[index]!.left, 0);
        expect(rect.top).toBeCloseTo(positions[index]!.top, 0);
      }
    }
    await select("Intelligentes");
    expect(c.getByRole("button", { name: "Voir les albums de Collection 1" })).toBeVisible();
    expect(c.queryByRole("button", { name: "Voir les albums de Collection 2" })).toBeNull();
    await userEvent.click(list);
    expect(filter).toHaveTextContent("Intelligentes");
    await select("Manuelles");
    expect(c.queryByRole("button", { name: "Voir les albums de Collection 1" })).toBeNull();
    expect(c.getByRole("button", { name: "Voir les albums de Collection 2" })).toBeVisible();
    await select("Tout");
    expect(canvasElement.querySelectorAll(".collection-card")).toHaveLength(4);
    canvasElement.dataset.collectionsKindChecked = "passed";
  },
};
