import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createMemo, createSignal, For } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { CheckboxRow } from "../../../packages/ui/CheckboxRow";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import { AlbumCount } from "../../../src/components/AlbumCount";
import { ArtistCard } from "../../../src/components/ArtistCard";
import { FilterBar } from "../../../src/components/FilterBar";
import { distributions } from "../../../src/library/distribution";
import { filterArtists } from "../../../src/library/filtering";
import { catalogAlbumEditions } from "../../../src/library/group-album-editions";
import type { Album, Artist, Filters } from "../../../src/library/types";

export default { title: "Library/BrowsingFacts", parameters: { layout: "padded" } } satisfies Meta;
type Story = StoryObj;
const albums: Album[] = [
  {
    reference: "release:original",
    title: "Horizons",
    artist: "artist:camille",
    year: 1990,
    compilation: false,
    tags: [],
    editionGroup: "horizons",
  },
  {
    reference: "release:preferred",
    title: "Horizons · édition préférée",
    artist: "artist:camille",
    year: 2000,
    compilation: false,
    tags: [],
    editionGroup: "horizons",
  },
];
const preferredAnnotations = {
  "release:preferred": {
    reference: "release:preferred",
    preferred_edition: true,
    loved: false,
    rating: null,
    note: null,
    tags: [],
  },
};
const artists: Artist[] = [
  {
    reference: "artist:camille",
    name: "Camille Martin",
    sortName: "Martin, Camille",
    genre: "Jazz",
    country: null,
    biography: "",
    artwork: false,
  },
];

export const ArtistSortName: Story = {
  render: () => {
    const [filters, setFilters] = createSignal<Filters>({
      mode: "both",
      years: [1990, 2000],
      alphabet: [13, 13],
      query: "",
      includeUnknownYear: true,
    });
    return (
      <section class="page library-page" style={{ width: "min(100%, 900px)" }}>
        <FilterBar
          yearDomain={[1990, 2000]}
          value={filters()}
          setValue={setFilters}
          histogram={distributions(artists, albums, filters(), true)}
          countLabel="artistes"
          resultCount={filterArtists(artists, albums, filters()).length}
          hasUnknownYear={false}
        />
        <output aria-label="Artistes visibles">
          {filterArtists(artists, albums, filters())
            .map((artist) => artist.name)
            .join(" · ")}
        </output>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("button", { name: "M : 1 artistes" })).toBeVisible();
    expect(c.getByRole("button", { name: "C : 0 artistes" })).toBeVisible();
    expect(c.getByRole("button", { name: "1990 : 1 artistes" })).toBeVisible();
    expect(c.getByLabelText("Artistes visibles")).toHaveTextContent("Camille Martin");
    await userEvent.click(c.getByRole("button", { name: "C : 0 artistes" }));
    expect(c.getByLabelText("Artistes visibles").textContent).toBe("");
    await userEvent.click(c.getByRole("button", { name: "Tout afficher" }));
    expect(c.getByLabelText("Artistes visibles")).toHaveTextContent("Camille Martin");
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.browsingFactsChecked = "passed";
  },
};

export const GroupedEditionCount: Story = {
  render: () => {
    const [separate, setSeparate] = createSignal(false);
    const rows = createMemo(() =>
      catalogAlbumEditions(albums, "albums", preferredAnnotations, separate()),
    );
    return (
      <section class="page library-page" style={{ width: "min(100%, 900px)" }}>
        <CheckboxRow checked={separate()} onChange={(e) => setSeparate(e.currentTarget.checked)}>
          Afficher toutes les éditions
        </CheckboxRow>
        <p aria-label="Albums affichés">
          <AlbumCount value={rows().length} />
        </p>
        <div class="album-grid">
          <For each={rows()}>
            {(album) => (
              <AlbumCardView
                href="#"
                title={album.title}
                year={album.year ?? ""}
                reference={album.reference}
                artwork={<div class="artwork missing-art">♪</div>}
                actions={null}
              />
            )}
          </For>
        </div>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByLabelText("Albums affichés")).toHaveTextContent(/^1 album$/);
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(1);
    expect(c.getByText("Horizons · édition préférée")).toBeVisible();
    await userEvent.click(c.getByRole("checkbox", { name: "Afficher toutes les éditions" }));
    expect(c.getByLabelText("Albums affichés")).toHaveTextContent(/^2 albums$/);
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(2);
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.browsingFactsChecked = "passed";
  },
};

export const ArtistPreviewEditions: Story = {
  render: () => {
    const [separate, setSeparate] = createSignal(false);
    const rows = createMemo(() =>
      catalogAlbumEditions(albums, "albums", preferredAnnotations, separate()),
    );
    const cover = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#253d48"/><circle cx="150" cy="150" r="85" fill="#788f9b"/></svg>')}`;
    return (
      <section class="page library-page" style={{ width: "min(100%, 400px)" }}>
        <CheckboxRow checked={separate()} onChange={(e) => setSeparate(e.currentTarget.checked)}>
          Afficher toutes les éditions
        </CheckboxRow>
        <div class="artist-featured-library">
          <div class="library-results" style={{ height: "520px", flex: "none" }}>
            <ul class="artist-presentations artist-presentations-discography">
              <li>
                <ArtistCard
                  view="discography"
                  name="Camille Martin"
                  href="#/artist/camille"
                  metadata="Jazz"
                  albumCount={rows().length}
                  image={cover}
                  fallback={null}
                  play={null}
                >
                  <div class="artist-presentation-thumbnails">
                    <For each={rows()}>
                      {(album) => (
                        <div class="artist-album-preview">
                          <a href={`#/album/${album.reference}`} title={album.title}>
                            <img class="artwork" src={cover} alt={album.title} />
                          </a>
                        </div>
                      )}
                    </For>
                  </div>
                </ArtistCard>
              </li>
            </ul>
          </div>
        </div>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText(/^1 album$/)).toBeVisible();
    expect(canvasElement.querySelectorAll(".artist-album-preview")).toHaveLength(1);
    expect(c.getByAltText("Horizons · édition préférée")).toBeVisible();
    await userEvent.click(c.getByRole("checkbox", { name: "Afficher toutes les éditions" }));
    expect(c.getByText(/^2 albums$/)).toBeVisible();
    expect(canvasElement.querySelectorAll(".artist-album-preview")).toHaveLength(2);
    expect(c.getByAltText("Horizons")).toBeVisible();
    const card = canvasElement.querySelector(".artist-presentation")!.getBoundingClientRect();
    for (const element of canvasElement.querySelectorAll(".artist-album-preview")) {
      const cover = element.getBoundingClientRect();
      expect(cover.left).toBeGreaterThanOrEqual(card.left);
      expect(cover.right).toBeLessThanOrEqual(card.right);
    }
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.browsingFactsChecked = "passed";
  },
};
