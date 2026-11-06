import { For, Show, createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within, userEvent } from "storybook/test";
import { PublicationSections } from "../../../src/components/PublicationSections";
import { ArtistPublicationChoice } from "../../../src/components/ArtistPublicationChoice";
import { ReleaseTypeFilter } from "../../../src/components/ReleaseTypeFilter";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import type { Album } from "../../../src/library/types";
import type { ReleaseCategory } from "../../../src/library/release-types";
import { t } from "../../../src/i18n";
const albums: Album[] = ["album", "ep", "single", "unknown"].map((kind, n) => ({
  reference: `release:fictional-${n}`,
  title: ["Paysages", "À l’aube", "Éclats", "Carnet"][n]!,
  releaseCategory: kind as ReleaseCategory,
  artist: "artist:fictional",
  year: 2000 + n,
  compilation: false,
  tags: [],
}));
function Scene() {
  const [view, setView] = createSignal<"filters" | "sections">("filters"),
    [category, setCategory] = createSignal<ReleaseCategory>();
  const rows = () =>
    albums.filter((a) => view() === "sections" || !category() || a.releaseCategory === category());
  return (
    <div class="page artist-content">
      <ArtistPublicationChoice value={view()} onChange={setView} />
      <Show when={view() === "filters"}>
        <ReleaseTypeFilter albums={albums} value={category()} onChange={setCategory} />
      </Show>
      <PublicationSections grouped={view() === "sections"} albums={rows()}>
        {(editions) => (
          <div class="album-grid">
            <For each={editions}>
              {(a) => (
                <AlbumCardView
                  href="#fictional"
                  title={a.title}
                  year={a.year!}
                  artwork={
                    <div class="artwork">
                      <span>{a.title}</span>
                    </div>
                  }
                  actions={null}
                />
              )}
            </For>
          </div>
        )}
      </PublicationSections>
    </div>
  );
}
const meta = {
  title: "Catalog/PublicationSections",
  component: Scene,
  render: () => <Scene />,
} satisfies Meta<typeof Scene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Switching: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("button", { name: "EP (1)" })).toBeVisible();
    await userEvent.click(c.getByRole("combobox"));
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", {
        name: t("Sections séparées par type"),
      }),
    );
    expect(c.queryByRole("button", { name: "EP (1)" })).toBeNull();
    for (const label of ["Albums", "EP", "Singles", "Type non renseigné"])
      expect(c.getByRole("region", { name: t(label) })).toBeVisible();
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(4);
    canvasElement.dataset.publicationsChecked = "passed";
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
