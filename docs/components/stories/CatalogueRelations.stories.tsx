import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { ArtistRelationsView, TrackVersionsView } from "../../../src/components/CatalogueRelations";
import type { ArtistRelations, TrackVersions } from "../../../src/library/catalogue-relations";

const local = "@phemios/local/";
const related = {
  reference: `track:${local}reissue`,
  title: "Signaux dans la nuit",
  release: `release:${local}reissue`,
  album_title: "Réédition",
};
const versions: TrackVersions = {
  same_recording: { items: [related], total: 1 },
  same_work: {
    items: [
      {
        ...related,
        reference: `track:${local}live`,
        title: "Signaux (sur scène)",
        qualifiers: ["live"],
      },
    ],
    total: 1,
  },
};
const member = {
  reference: `artist:${local}camille`,
  name: "Camille Laurent",
  credited_as: null,
  artist_mbid: "22222222-2222-4222-8222-222222222222",
  side: "member" as const,
  role: "member of band",
  attributes: ["guitar"],
  began: "1980",
  ended: "1983",
  over: true,
  source: "musicbrainz",
};
const relations: ArtistRelations = {
  memberships: {
    items: [member, { ...member, began: "1997", ended: null, over: false }],
    total: 2,
  },
  credit_contributions: {
    tracks: { items: [{ ...related, roles: ["producer"] }], total: 1 },
    editions: { items: [], total: 0 },
  },
};
function Example() {
  return (
    <main class="page">
      <h2>Artiste</h2>
      <ArtistRelationsView relations={relations} />
      <h2>Piste</h2>
      <TrackVersionsView versions={versions} />
    </main>
  );
}
const meta = { title: "Catalog/CatalogueRelations", component: Example } satisfies Meta<
  typeof Example
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Related: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.queryByRole("link", { name: "Camille Laurent" })).toBeNull();
    await userEvent.click(c.getByText("Membres"));
    const members = c.getAllByRole("link", { name: "Camille Laurent" });
    expect(members).toHaveLength(2);
    expect(members[0]).toHaveAttribute(
      "href",
      "#/participations/artist%3A%40phemios%2Flocal%2Fcamille",
    );
    expect(c.getByText(/1980 – 1983/)).toBeVisible();
    expect(c.getByText(/Depuis 1997/)).toBeVisible();
    await userEvent.click(c.getByText("Contributions aux pistes"));
    expect(c.getByText("Producteur")).toBeVisible();
    await userEvent.click(c.getByText("Même enregistrement"));
    await userEvent.click(c.getByText("Autres enregistrements de l’œuvre"));
    expect(c.getByRole("link", { name: "Signaux (sur scène)" })).toHaveAttribute(
      "href",
      "#/track/track%3A%40phemios%2Flocal%2Flive",
    );
    expect(c.getByText("En concert")).toBeVisible();
    for (const box of canvasElement.querySelectorAll(".catalogue-relation"))
      expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth + 1);
    canvasElement.dataset.musicRelationsChecked = "passed";
  },
};
export const Narrow: Story = {
  ...Related,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
