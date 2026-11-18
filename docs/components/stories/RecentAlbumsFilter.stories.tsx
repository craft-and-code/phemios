import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, For, Show } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { RecentAlbumsFilter } from "../../../src/components/RecentAlbumsFilter";
import { CoverSize } from "../../../src/components/CoverSize";
import { CatalogActions } from "../../../src/components/CatalogActions";
const meta = {
  title: "Catalog/RecentAlbumsFilter",
  component: RecentAlbumsFilter,
  args: { active: false, onToggle: () => {} },
} satisfies Meta<typeof RecentAlbumsFilter>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Toggle: Story = {
  render: () => {
    const [active, setActive] = createSignal(false);
    return (
      <div class="catalog-tools">
        <CoverSize disabled={false} value={150} resetValue={150} onChange={() => {}} />
        <CatalogActions
          leading={<RecentAlbumsFilter active={active()} onToggle={() => setActive(!active())} />}
          reverse={false}
          compact={false}
          onReverse={() => {}}
          onCompact={() => {}}
        />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      toggle = canvas.getByRole("button", { name: "Ajoutés ces 30 derniers jours" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    const sort = canvas.getByRole("button", { name: "Inverser l’ordre alphabétique" });
    expect(toggle.nextElementSibling).toBe(sort);
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "false");
  },
};

export const MatchesOtherCatalogues: Story = {
  render: () => {
    const [recent, setRecent] = createSignal(false);
    return (
      <For each={["Albums", "Coffrets", "Compilations", "Genres", "Compositeurs"]}>
        {(label) => (
          <section aria-label={label} style={{ width: "min(100%, 750px)" }}>
            <h2>{label}</h2>
            <div class="catalog-tools">
              <CoverSize value={150} disabled={false} onChange={() => {}} />
              <CatalogActions
                leading={
                  <Show when={label === "Albums"}>
                    <RecentAlbumsFilter active={recent()} onToggle={() => setRecent(!recent())} />
                  </Show>
                }
                reverse={false}
                compact={false}
                onReverse={() => {}}
                onCompact={() => {}}
                onGrid={() => {}}
                onCoverFlow={() => {}}
              >
                <button type="button" class="icon-button" aria-label="Créer une collection" />
              </CatalogActions>
            </div>
          </section>
        )}
      </For>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const geometry = () =>
      canvas.getAllByRole("region").map((section) => {
        const toolbar = section.querySelector(".catalog-tools")!.getBoundingClientRect();
        const slider = section.querySelector("input")!.getBoundingClientRect();
        const value = section.querySelector("output")!.getBoundingClientRect();
        expect(slider.width).toBeGreaterThan(60);
        return {
          readout: value.left - toolbar.left,
          gap: value.left - slider.right,
        };
      });
    const compare = () => {
      const [albums, ...others] = geometry();
      for (const view of others) {
        expect(albums!.readout).toBeCloseTo(view.readout, 0);
        expect(albums!.gap).toBeCloseTo(view.gap, 0);
      }
    };
    const albums = within(canvas.getByRole("region", { name: "Albums" }));
    const recent = albums.getByRole("button", { name: "Ajoutés ces 30 derniers jours" });
    const sort = albums.getByRole("button", { name: "Inverser l’ordre alphabétique" });
    const list = albums.getByRole("button", { name: "Liste compacte" });
    const checkPlacement = () => {
      expect(recent.parentElement).toBe(sort.parentElement);
      expect(recent.nextElementSibling).toBe(sort);
      const left = recent.getBoundingClientRect();
      const first = sort.getBoundingClientRect();
      const next = list.getBoundingClientRect();
      const gap = next.left - first.right;
      expect(left.top).toBeCloseTo(first.top, 0);
      expect(gap).toBeGreaterThan(0);
      expect(first.left - left.right).toBeCloseTo(2 * gap, 0);
    };
    compare();
    checkPlacement();
    await userEvent.click(recent);
    expect(recent).toHaveAttribute("aria-pressed", "true");
    compare();
    checkPlacement();
    canvasElement.dataset.coverSizeAlignmentChecked = "passed";
  },
};

export const MatchesOtherCataloguesNarrow: Story = {
  ...MatchesOtherCatalogues,
  decorators: [
    (Story) => (
      <div style={{ width: "360px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
