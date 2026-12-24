import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { createSignal, For } from "solid-js";
import { ArtistCard } from "../../../src/components/ArtistCard";
import { ArtistAlbumOrderChoice } from "../../../src/components/ArtistAlbumOrderChoice";
import {
  artistAlbumPreviews,
  type ArtistAlbumOrder,
} from "../../../src/library/artist-presentation";
import type { ArtistView } from "../../../src/library/tool-preferences";
import type { Album } from "../../../src/library/types";
import photo from "../fixtures/artist-magazine-photo.png";

const albums: readonly Album[] = [
  { reference: "release:first", title: "First", year: 1974, rating: 5 },
  { reference: "release:favourite", title: "Favourite", year: 1985, favourite: true },
  { reference: "release:later", title: "Later", year: 1996 },
  { reference: "release:latest", title: "Latest", year: 2004 },
].map((row) => ({ ...row, artist: "artist:example", compilation: false, tags: [] }));

function Demo() {
  const [order, setOrder] = createSignal<ArtistAlbumOrder>("automatic");
  const selection = (view: ArtistView) =>
    artistAlbumPreviews(albums, {
      view,
      order: order(),
      locale: "fr",
      seed: 1,
    });
  return (
    <>
      <div class="settings-libraries">
        <div class="settings-card">
          <h2>Affichage de la bibliothèque</h2>
          <ArtistAlbumOrderChoice value={order()} onChange={setOrder} />
          <output aria-label="Cartes">
            {selection("discography")
              .map(({ title }) => title)
              .join(", ")}
          </output>
        </div>
      </div>
      <ul class="artist-presentations artist-presentations-editorial" data-album-order={order()}>
        <li>
          <ArtistCard
            view="editorial"
            name="The Northern Lights"
            href="#/artist/example"
            metadata="Post-rock · Islande"
            albumCount={albums.length}
            image={photo}
            fallback={null}
            play={null}
          >
            <div class="artist-presentation-thumbnails">
              <For each={selection("editorial")}>
                {(album) => (
                  <div class="artist-album-preview">
                    <a href={`#/album/${encodeURIComponent(album.reference)}`} title={album.title}>
                      <div class="artwork">{album.title}</div>
                    </a>
                  </div>
                )}
              </For>
            </div>
          </ArtistCard>
        </li>
      </ul>
    </>
  );
}

const meta = { title: "Settings/ArtistAlbumOrder", component: Demo } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const PreviewSelection: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole("combobox", { name: "Albums mis en avant chez les artistes" });
    const settings = canvasElement.querySelector(".settings-card")!.getBoundingClientRect();
    const box = field.getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual(settings.left);
    expect(box.right).toBeLessThanOrEqual(settings.right);
    expect(field).toHaveTextContent("Sélection automatique");
    const select = async (label: string) => {
      await userEvent.click(field);
      const option = within(document.body).getByRole("option", { name: label });
      await waitFor(() => expect(option).toBeVisible());
      await userEvent.click(option);
      expect(field).toHaveTextContent(label);
    };
    const card = canvas.getByRole("article");
    const covers = () => [...card.querySelectorAll<HTMLAnchorElement>(".artist-album-preview > a")];
    const checkEditorial = (titles: string[], newestLast = false) => {
      const links = covers();
      expect(links.map((cover) => cover.title)).toEqual(titles);
      const visible = links.filter((cover) => cover.getClientRects().length > 0);
      expect(visible.length).toBeGreaterThan(0);
      expect(visible.map((cover) => cover.title)).toEqual(
        newestLast ? titles.slice(-visible.length) : titles.slice(0, visible.length),
      );
      for (let index = 1; index < visible.length; index++)
        expect(visible[index]!.getBoundingClientRect().left).toBeGreaterThanOrEqual(
          visible[index - 1]!.getBoundingClientRect().right,
        );
      const cover = newestLast ? visible.at(-1)! : visible[0]!;
      expect(cover).toBeVisible();
      const bounds = card.getBoundingClientRect();
      const rect = cover.getBoundingClientRect();
      const identity = card.querySelector(".artist-presentation-name")!.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(bounds.left);
      expect(rect.right).toBeLessThanOrEqual(bounds.right);
      expect(rect.top).toBeGreaterThanOrEqual(bounds.top);
      expect(rect.bottom).toBeLessThanOrEqual(bounds.bottom);
      expect(rect.left >= identity.right || rect.top >= identity.bottom).toBe(true);
      cover.scrollIntoView({ block: "nearest" });
      const { x, y, width, height } = cover.getBoundingClientRect();
      expect(
        canvasElement.ownerDocument.elementFromPoint(x + width / 2, y + height / 2)?.closest("a"),
      ).toBe(cover);
    };
    await select("Favoris d’abord");
    expect(canvas.getByLabelText("Cartes")).toHaveTextContent("Favourite, First");
    checkEditorial(["Favourite", "First", "Latest"]);
    await select("Dernières parutions");
    expect(canvas.getByLabelText("Cartes")).toHaveTextContent("Latest, Later");
    checkEditorial(["Favourite", "Later", "Latest"], true);
    await select("Premières parutions");
    checkEditorial(["First", "Favourite", "Later"]);
    canvasElement.dataset.artistAlbumOrderChecked = "passed";
  },
};

export const Narrow: Story = {
  play: PreviewSelection.play!,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
