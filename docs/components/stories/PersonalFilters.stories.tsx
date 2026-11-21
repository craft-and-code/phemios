import { createSignal } from "solid-js";
import { createJSXDecorator, type Meta, type StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { CoverSize } from "../../../src/components/CoverSize";
import { PersonalFilters } from "../../../src/components/PersonalFilters";
import { CatalogActions } from "../../../src/components/CatalogActions";
import { Icon } from "../../../src/components/Icon";
import { StickyHeader } from "../../../src/components/StickyHeader";
import { PersonalSortSelect } from "../../../src/components/PersonalSortSelect";
import { TagsFilters } from "../../../src/components/TagsFilters";
import type { PersonalSortMode } from "../../../src/library/personal-sort";

const meta = {
  title: "Library/PersonalFilters",
  component: PersonalFilters,
  args: {
    mode: "ratings",
    kind: "all",
    onKind: () => {},
    bounds: { minimum: 1, maximum: 5, onRange: () => {} },
  },
  render: (args) => {
    const [count, setCount] = createSignal<number>();
    return (
      <>
        <PersonalFilters {...args} count={count()}>
          <CatalogActions reverse={false} compact={false} onCompact={() => {}} onReverse={() => {}}>
            <button type="button" class="icon-button" aria-label="Créer une collection">
              <Icon name="library" />
            </button>
          </CatalogActions>
        </PersonalFilters>
        <div class="inline-actions">
          <button type="button" onClick={() => setCount(42)}>
            Charger le compteur
          </button>
          <button type="button" onClick={() => setCount(123456)}>
            Grand compteur
          </button>
          <button type="button" onClick={() => setCount(undefined)}>
            Simuler une erreur
          </button>
        </div>
      </>
    );
  },
} satisfies Meta<typeof PersonalFilters>;
export default meta;
type Story = StoryObj<typeof meta>;
const checkHeader: NonNullable<Story["play"]> = async ({ canvasElement }) => {
  await document.fonts.ready;
  const c = within(canvasElement);
  const frame = () => canvasElement.querySelector(".selection-filter-row")!.getBoundingClientRect();
  const actions = () => canvasElement.querySelector(".catalog-actions")!.getBoundingClientRect();
  const initial = actions();
  expect(Math.abs(initial.right - frame().right)).toBeLessThan(1);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
  expect(canvasElement.querySelector(".result-count")).toBeNull();
  for (const caption of ["Charger le compteur", "Grand compteur", "Simuler une erreur"]) {
    await userEvent.click(c.getByRole("button", { name: caption }));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const current = actions();
    expect(Math.abs(current.right - initial.right)).toBeLessThan(1);
    expect(Math.abs(current.top - initial.top)).toBeLessThan(1);
    if (caption === "Simuler une erreur") {
      expect(canvasElement.querySelector(".result-count")).toBeNull();
    } else {
      expect(canvasElement.querySelector(".result-count")).toHaveTextContent(
        caption === "Grand compteur" ? "123" : "42 résultat(s)",
      );
    }
  }
  canvasElement.dataset.personalHeaderChecked = "passed";
};
export const LoadingCount: Story = { play: checkHeader };
export const AlbumLoadingCount: Story = { args: { kind: "albums" }, play: checkHeader };
export const FavouritesLoadingCount: Story = {
  args: { mode: "favourites", bounds: undefined },
  play: checkHeader,
};

export const FavouritesAlbumLoadingCount: Story = {
  args: { mode: "favourites", kind: "albums", bounds: undefined },
  play: checkHeader,
};

function countToSortGap(canvasElement: HTMLElement, sort: HTMLElement) {
  const count = canvasElement.querySelector(".result-count")!.getBoundingClientRect();
  const select = sort.getBoundingClientRect();
  expect(count.top).toBeLessThan(select.bottom);
  expect(count.bottom).toBeGreaterThan(select.top);
  const gap = select.left - count.right;
  expect(gap).toBeGreaterThanOrEqual(11);
  expect(gap).toBeLessThanOrEqual(13);
  return gap;
}

const checkSort: NonNullable<Story["play"]> = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const sort = canvas.getByRole("combobox", { name: "Trier par" });
  const reverse = canvas.getByRole("button", { name: "Inverser le tri" });
  expect(sort).toHaveTextContent("Ordre d’ajout");
  expect(reverse).toHaveAttribute("aria-pressed", "false");
  sort.focus();
  await userEvent.keyboard("{Enter}{End}{Enter}");
  expect(sort).toHaveTextContent("Ordre alphabétique");
  expect(sort).toHaveFocus();
  await userEvent.click(reverse);
  expect(reverse).toHaveAttribute("aria-pressed", "true");
  expect(canvas.getByText("Ordre alphabétique · inversé")).toHaveAttribute("role", "status");
  const row = canvasElement.querySelector(".selection-filter-row")!.getBoundingClientRect();
  const compact = canvas.getByRole("button", { name: "Liste compacte" });
  const collection = canvas.getByRole("button", { name: "Créer une collection" });
  const centre = (control: HTMLElement) => {
    const rect = control.getBoundingClientRect();
    return (rect.top + rect.bottom) / 2;
  };
  if (row.width > 550) {
    countToSortGap(canvasElement, sort);
    for (const control of [reverse, compact, collection])
      expect(centre(control)).toBeCloseTo(centre(sort), 0);
  }
  for (const control of [sort, reverse, compact, collection]) {
    const box = control.getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual(row.left - 1);
    expect(box.right).toBeLessThanOrEqual(row.right + 1);
  }
  canvasElement.dataset.personalSortChecked = "passed";
};

function SortActions(props: {
  onCreate?: () => void;
  onCompactChanged?: (compact: boolean) => void;
}) {
  const [mode, setMode] = createSignal<PersonalSortMode>("added");
  const [reverse, setReverse] = createSignal(false);
  const [compact, setCompact] = createSignal(false);
  return (
    <CatalogActions
      leading={<PersonalSortSelect value={mode()} reverse={reverse()} onChange={setMode} />}
      reverseLabel="Inverser le tri"
      reverse={reverse()}
      compact={compact()}
      onCompact={() => {
        const next = !compact();
        setCompact(next);
        props.onCompactChanged?.(next);
      }}
      onReverse={() => setReverse(!reverse())}
    >
      <button
        type="button"
        class="icon-button"
        aria-label="Créer une collection"
        onClick={props.onCreate}
      >
        <Icon name="library" />
      </button>
    </CatalogActions>
  );
}

export const RatingsSort: Story = {
  render: (args) => (
    <PersonalFilters {...args} count={24}>
      <SortActions />
    </PersonalFilters>
  ),
  play: checkSort,
};

export const FavouritesSort: Story = {
  ...RatingsSort,
  args: { mode: "favourites", bounds: undefined },
};

export const TagsSort: Story = {
  render: () => (
    <TagsFilters
      vocabulary={[
        { key: "live", label: "Live", count: 8 },
        { key: "mix", label: "Mix", count: 16 },
      ]}
      query=""
      selected={[]}
      count={24}
      onSelect={() => {}}
    >
      <SortActions />
    </TagsFilters>
  ),
  play: checkSort,
};

export const TagsSortNarrow: Story = {
  ...TagsSort,
  decorators: [
    (Story) => (
      <div style={{ width: "230px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const RatingsAlbumSortAlignment: Story = {
  render: (args) => {
    const [kind, setKind] = createSignal(args.kind);
    return (
      <div style={{ width: "62.5rem" }}>
        <PersonalFilters {...args} kind={kind()} count={123456} onKind={setKind}>
          <SortActions />
        </PersonalFilters>
      </div>
    );
  },
  play: async ({ args, canvasElement }) => {
    await document.fonts.ready;
    const canvas = within(canvasElement);
    const sort = canvas.getByRole("combobox", { name: "Trier par" });
    const kind = canvas.getByRole("combobox", {
      name: args.mode === "ratings" ? "Type d’élément noté" : "Type de favori",
    });
    const mid = (node: Element) => {
      const rect = node.getBoundingClientRect();
      return (rect.top + rect.bottom) / 2;
    };
    sort.focus();
    await userEvent.keyboard("{Enter}{End}{Enter}");
    expect(sort).toHaveTextContent("Ordre alphabétique");
    expect(mid(sort)).toBeCloseTo(mid(kind), 0);
    const initial = sort.getBoundingClientRect();
    const initialGap = countToSortGap(canvasElement, sort);
    kind.focus();
    await userEvent.keyboard("{Enter}{ArrowDown}{ArrowDown}{Enter}");
    expect(kind).toHaveTextContent("Albums");
    const collection = canvas.getByRole("button", { name: "Créer une collection" });
    expect(mid(sort)).toBeCloseTo(mid(kind), 0);
    expect(mid(collection)).toBeCloseTo(mid(kind), 0);
    expect(countToSortGap(canvasElement, sort)).toBeCloseTo(initialGap, 0);
    await userEvent.keyboard("{Enter}{ArrowUp}{Enter}");
    expect(kind).toHaveTextContent("Artistes");
    expect(canvas.getByRole("button", { name: "Créer une collection" })).toBeEnabled();
    expect(mid(sort)).toBeCloseTo(mid(kind), 0);
    expect(countToSortGap(canvasElement, sort)).toBeCloseTo(initialGap, 0);
    expect(sort.getBoundingClientRect().width).toBeCloseTo(initial.width, 0);
    expect(sort.querySelector("span")!.scrollWidth).toBeLessThanOrEqual(
      sort.querySelector("span")!.clientWidth,
    );
    canvasElement.dataset.albumSortAlignment = "passed";
  },
};

export const FavouritesAlbumSortAlignment: Story = {
  ...RatingsAlbumSortAlignment,
  args: { mode: "favourites", bounds: undefined },
};

/** Keep the real sidebar/page insets when checking the native default content width. */
export const RatingsDefaultWindow: Story = {
  ...RatingsSort,
  parameters: { layout: "fullscreen" },
  decorators: [
    createJSXDecorator((Story) => (
      <>
        <style>{`.component-frame:has(.notes-default-window) { max-width: none; padding: 0; border: 0; border-radius: 0; }`}</style>
        <div class="app notes-default-window">
          <header class="topbar">Phémios</header>
          <aside class="sidebar">
            <nav>
              <a href="#/rated" aria-current="page">
                Notes
              </a>
              <a href="#/tags">Étiquettes</a>
            </nav>
          </aside>
          <main id="content">
            <section class="page result-page">
              <StickyHeader>
                <Story />
              </StickyHeader>
            </section>
          </main>
          <footer class="player-bar" />
        </div>
      </>
    )),
  ],
  play: async (context) => {
    await checkSort(context);
    const root = context.canvasElement;
    const compact = within(root).getByRole("button", { name: "Liste compacte" });
    const create = within(root).getByRole("button", { name: "Créer une collection" });
    expect(compact.compareDocumentPosition(create) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    if (innerWidth === 1280) {
      const left = root.querySelector(".personal-filter-controls")!.getBoundingClientRect();
      const right = root.querySelector(".selection-filter-end")!.getBoundingClientRect();
      expect(Math.abs(left.top + left.height / 2 - right.top - right.height / 2)).toBeLessThan(1);
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    root.dataset.defaultNotesWindowChecked = "passed";
  },
};

export const StableFavouritesActions: Story = {
  args: { mode: "favourites", bounds: undefined },
  render: (args) => {
    const [kind, setKind] = createSignal(args.kind);
    const [created, setCreated] = createSignal(0);
    const [compact, setCompact] = createSignal(false);
    const [size, setSize] = createSignal(150);
    return (
      <section
        class="page personal-item-page result-page personal-selection-page"
        classList={{
          "density-compact": compact(),
          "favourites-page": args.mode === "favourites",
          "rated-page": args.mode === "ratings",
        }}
      >
        <StickyHeader separator={false}>
          <PersonalFilters
            {...args}
            kind={kind()}
            onKind={setKind}
            count={24}
            sizing={<CoverSize value={size()} disabled={false} onChange={setSize} />}
          >
            <SortActions onCreate={() => setCreated(created() + 1)} onCompactChanged={setCompact} />
          </PersonalFilters>
        </StickyHeader>
        <output aria-label="Collection intents">{created()}</output>
      </section>
    );
  },
  play: async ({ args, canvasElement }) => {
    await document.fonts.ready;
    const canvas = within(canvasElement);
    const filter = canvas.getByRole("combobox", {
      name: args.mode === "favourites" ? "Type de favori" : "Type d’élément noté",
    });
    const actions = canvasElement.querySelector(".catalog-actions")!;
    const controls = [...actions.querySelectorAll("button")];
    const initial = controls.map((button) => button.getBoundingClientRect());
    const collection = canvas.getByRole("button", { name: "Créer une collection" });
    const kinds =
      args.mode === "favourites"
        ? (["all", "artists", "albums", "tracks", "labels", "collections"] as const)
        : (["all", "artists", "albums", "tracks", "labels"] as const);
    let admitted = 0;
    for (const index of kinds.keys()) {
      filter.focus();
      await userEvent.keyboard("{Enter}{Home}" + "{ArrowDown}".repeat(index) + "{Enter}");
      expect([...actions.querySelectorAll("button")]).toEqual(controls);
      for (const [n, button] of controls.entries()) {
        const rect = button.getBoundingClientRect();
        expect(rect.left).toBeCloseTo(initial[n]!.left, 0);
        expect(rect.top).toBeCloseTo(initial[n]!.top, 0);
        expect(rect.width).toBeGreaterThanOrEqual(24);
        expect(rect.right).toBeLessThanOrEqual(innerWidth);
      }
      expect(collection).toBeEnabled();
      await userEvent.click(collection);
      admitted++;
      expect(canvas.getByRole("status", { name: "Collection intents" })).toHaveTextContent(
        String(admitted),
      );
      expect(canvas.queryByRole("button", { name: "Cover Flow" })).toBeNull();
      const header = canvasElement.querySelector(".page-sticky-header")!;
      const before = header.getBoundingClientRect();
      const nodes = [...header.querySelectorAll("button, input")];
      const frames = nodes.map((node) => node.getBoundingClientRect());
      const compact = canvas.getByRole("button", { name: "Liste compacte" });
      for (const pressed of ["true", "false"]) {
        await userEvent.click(compact);
        expect(compact).toHaveAttribute("aria-pressed", pressed);
        const after = header.getBoundingClientRect();
        expect(after.width).toBeCloseTo(before.width, 0);
        expect(after.height).toBeCloseTo(before.height, 0);
        expect([...header.querySelectorAll("button, input")]).toEqual(nodes);
        for (const [n, node] of nodes.entries()) {
          expect(node.getBoundingClientRect().left).toBeCloseTo(frames[n]!.left, 0);
          expect(node.getBoundingClientRect().top).toBeCloseTo(frames[n]!.top, 0);
        }
        expect(canvas.getByRole("slider", { name: "Taille des pochettes" })).toBeEnabled();
      }
    }
    filter.focus();
    await userEvent.keyboard("{Enter}{Home}{Enter}");
    expect(collection).toBeEnabled();
    canvasElement.dataset.personalActionsStableChecked = "passed";
  },
};

export const StableRatingsActions: Story = {
  ...StableFavouritesActions,
  args: { mode: "ratings", bounds: { minimum: 1, maximum: 5, onRange: () => {} } },
};
