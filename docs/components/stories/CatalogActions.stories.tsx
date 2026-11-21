import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { CatalogActions } from "../../../src/components/CatalogActions";
import { t } from "../../../src/i18n";
import { Icon } from "../../../src/components/Icon";
import { CollectionManagerToolbar } from "../../../src/components/CollectionManagerToolbar";
import { StickyHeader } from "../../../src/components/StickyHeader";
import type { CollectionKindFilter } from "../../../src/library/collection-kind-filter";
import { createCatalogPresentation } from "../../../src/navigation/catalog-presentation";
const meta = {
  title: "Controls/CatalogActions",
  component: CatalogActions,
  args: { reverse: false, compact: false, onReverse: () => {}, onCompact: () => {} },
  render: () => {
    const [reverse, setReverse] = createSignal(false);
    const view = createCatalogPresentation(() => "albums");
    return (
      <CatalogActions
        reverse={reverse()}
        compact={view.value() === "list"}
        coverFlow={view.value() === "cover-flow"}
        onReverse={() => setReverse(!reverse())}
        onCompact={() => {
          view.select("list");
        }}
        onGrid={() => {
          view.select("grid");
        }}
        onCoverFlow={() => {
          view.select("cover-flow");
        }}
      >
        <button class="icon-button" aria-label="Collection">
          <Icon name="library" />
        </button>
      </CatalogActions>
    );
  },
} satisfies Meta<typeof CatalogActions>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Interactive: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      buttons = canvas.getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Inverser l’ordre alphabétique",
      "Liste compacte",
      "Vue en grille",
      "Cover Flow",
      "Collection",
    ]);
    expect(getComputedStyle(buttons[0]!.parentElement!).gap).toBe("8px");
    for (const button of buttons) {
      const box = button.getBoundingClientRect();
      expect(box.width).toBe(36);
      expect(box.height).toBe(36);
    }
    await userEvent.click(buttons[3]!);
    await expect(buttons[3]!).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(buttons[1]!);
    await expect(buttons[3]!).toHaveAttribute("aria-pressed", "false");
    await expect(buttons[1]!).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(buttons[2]!);
    await expect(buttons[1]!).toHaveAttribute("aria-pressed", "false");
    await expect(buttons[2]!).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(buttons[0]!);
    await expect(buttons[0]!).toHaveAttribute("aria-pressed", "true");
  },
};

/** Genres has no separate grid action but retains the shared compact-list glyph. */
export const Genres: Story = {
  args: { compact: true },
  render: (args) => <CatalogActions {...args} />,
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", { name: t("Liste compacte") });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button.querySelector("svg")).toHaveClass("lucide-list");
  },
};

export const CollectionResultCount: Story = {
  render: () => {
    const [count, setCount] = createSignal<number>();
    const [kind, setKind] = createSignal<CollectionKindFilter>("all");
    return (
      <section class="page result-page personal-page collections-page">
        <StickyHeader>
          <CollectionManagerToolbar
            count={count()}
            kind={kind()}
            reverse={false}
            compact={false}
            editing={false}
            canCreate={true}
            onKind={setKind}
            onReverse={() => {}}
            onCompact={() => {}}
            onCreate={() => {}}
          />
        </StickyHeader>
        <button type="button" onClick={() => setCount(1234)}>
          Charger le compteur
        </button>
        <button type="button" onClick={() => setCount(0)}>
          Aucun résultat
        </button>
        <button type="button" onClick={() => setCount(undefined)}>
          Compteur indisponible
        </button>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toolbar = canvasElement.querySelector(".collection-manager-toolbar")!;
    expect(toolbar.querySelector(".result-count")).toBeNull();
    const actions = toolbar.querySelector(".catalog-actions")!;
    const initial = actions.getBoundingClientRect();
    await userEvent.click(canvas.getByRole("button", { name: "Charger le compteur" }));
    const counter = within(toolbar as HTMLElement).getByRole("status");
    expect(counter).toHaveTextContent("1 234 résultat(s)");
    const count = counter.getBoundingClientRect(),
      controls = actions.getBoundingClientRect();
    expect(Math.abs(controls.right - initial.right)).toBeLessThan(1);
    expect(Math.abs(controls.top - initial.top)).toBeLessThan(1);
    if (count.top < controls.bottom && count.bottom > controls.top) {
      expect(controls.left - count.right).toBeGreaterThanOrEqual(11);
      expect(controls.left - count.right).toBeLessThanOrEqual(13);
    } else {
      expect(controls.top - count.bottom).toBeGreaterThanOrEqual(11);
    }
    const frame = toolbar.getBoundingClientRect();
    for (const control of toolbar.querySelectorAll("button")) {
      const box = control.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(frame.left - 1);
      expect(box.right).toBeLessThanOrEqual(frame.right + 1);
    }
    await userEvent.click(canvas.getByRole("button", { name: "Aucun résultat" }));
    expect(counter).toHaveTextContent("0 résultat(s)");
    await userEvent.click(canvas.getByRole("button", { name: "Compteur indisponible" }));
    expect(toolbar.querySelector(".result-count")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Charger le compteur" }));
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.collectionCountChecked = "passed";
  },
};

export const CollectionPresentationToggle: Story = {
  render: () => {
    const [compact, setCompact] = createSignal(false);
    return (
      <section class="page result-page personal-page collections-page">
        <CollectionManagerToolbar
          count={4}
          kind="all"
          reverse={false}
          compact={compact()}
          editing={false}
          canCreate
          onKind={() => {}}
          onReverse={() => {}}
          onCompact={() => setCompact(!compact())}
          onCreate={() => {}}
        />
        <output aria-label="Collection presentation">{compact() ? "list" : "grid"}</output>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByRole("button", { name: "Vue en grille" })).toBeNull();
    const button = canvas.getByRole("button", { name: "Liste compacte" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    const rect = button.getBoundingClientRect();
    await userEvent.click(button);
    expect(canvas.getByRole("status", { name: "Collection presentation" })).toHaveTextContent(
      "list",
    );
    expect(button).toHaveAttribute("aria-pressed", "true");
    button.focus();
    await userEvent.keyboard("{Enter}");
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(canvas.getByRole("status", { name: "Collection presentation" })).toHaveTextContent(
      "grid",
    );
    expect(button.getBoundingClientRect().left).toBeCloseTo(rect.left, 0);
    expect(button.getBoundingClientRect().top).toBeCloseTo(rect.top, 0);
    expect(button).toHaveFocus();
    canvasElement.dataset.collectionToggleChecked = "passed";
  },
};
