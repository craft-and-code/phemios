import { Show, createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { PersonalFilters } from "../../../src/components/PersonalFilters";
import { CatalogActions } from "../../../src/components/CatalogActions";
import { Icon } from "../../../src/components/Icon";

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
