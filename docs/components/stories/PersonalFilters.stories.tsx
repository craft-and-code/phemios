import { Show, createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { PersonalFilters } from "../../../src/components/PersonalFilters";
import { CatalogActions } from "../../../src/components/CatalogActions";
import { Icon } from "../../../src/components/Icon";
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
          <CatalogActions
            reverse={false}
            compact={false}
            onCompact={() => {}}
            onReverse={args.kind === "albums" ? () => {} : undefined}
            onCoverFlow={
              args.kind === "albums" && args.mode === "favourites" ? () => {} : undefined
            }
          >
            <Show when={args.kind === "albums" || args.kind === "tracks"}>
              <button type="button" class="icon-button" aria-label="Créer une collection">
                <Icon name="library" />
              </button>
            </Show>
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
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(8);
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

function SortActions(props: { collection?: boolean; coverFlow?: boolean }) {
  const [mode, setMode] = createSignal<PersonalSortMode>("added");
  const [reverse, setReverse] = createSignal(false);
  const [compact, setCompact] = createSignal(false);
  return (
    <CatalogActions
      leading={<PersonalSortSelect value={mode()} reverse={reverse()} onChange={setMode} />}
      reverseLabel="Inverser le tri"
      reverse={reverse()}
      compact={compact()}
      onCompact={() => setCompact(!compact())}
      onReverse={() => setReverse(!reverse())}
      onCoverFlow={props.coverFlow ? () => {} : undefined}
    >
      <Show when={props.collection ?? true}>
        <button type="button" class="icon-button" aria-label="Créer une collection">
          <Icon name="library" />
        </button>
      </Show>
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
          <SortActions
            collection={kind() === "albums" || kind() === "tracks"}
            coverFlow={args.mode === "favourites" && kind() === "albums"}
          />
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
    expect(canvas.queryByRole("button", { name: "Créer une collection" })).toBeNull();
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
