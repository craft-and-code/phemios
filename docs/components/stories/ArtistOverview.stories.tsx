import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import landscape from "../../../public/demo/landscape.svg";
import { ArtistRelationsView } from "../../../src/components/CatalogueRelations";
import type { Membership } from "../../../src/library/catalogue-relations";
import { ArtistOverview } from "../../../src/components/ArtistOverview";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import { loadCountries } from "../fixtures/countries";
import { t } from "../../../src/i18n";
const activity = {
  active: false,
  kind: "Person",
  began: "1950-04-10",
  ended: "2024-05-11",
  homepage: "https://example.org/",
  sourceId: "11111111-1111-4111-8111-111111111111",
  fetchedAt: 1700000000,
};
const musician: Membership = {
  reference: "artist:@phemios/local/camille",
  name: "Camille Laurent",
  credited_as: null,
  artist_mbid: "22222222-2222-4222-8222-222222222222",
  side: "member",
  role: "member of band",
  attributes: ["guitar"],
  began: "1987",
  ended: null,
  over: false,
  source: "musicbrainz",
};
const external = {
  ...musician,
  reference: null,
  name: "Alex Morgan",
  artist_mbid: "33333333-3333-4333-8333-333333333333",
  contributor: { reference: "artist:@phemios/local/mbid:33333333-3333-4333-8333-333333333333" },
};
function Scene(props: { group?: boolean; noImages?: boolean }) {
  return (
    <div class="artist-body">
      <div
        class="artist-backdrop"
        aria-hidden="true"
        style={{ "background-image": `linear-gradient(#11121383,#111213bf),url("${landscape}")` }}
      />
      <div class="page artist-content">
        <ArtistOverview
          activity={
            props.group ? { ...activity, kind: "Group", began: "1987", ended: "2018" } : activity
          }
          country="France"
          countryCode="FR"
          loadCountries={loadCountries}
          actions={{
            reference: "artist:@phemios/local/horizons",
            showImages: () => {},
            imagesAvailable: !props.noImages,
          }}
        >
          <section class="biography">
            <h2>{t("Biographie")}</h2>
            <p>
              Les horizons explorent les paysages sonores, entre guitares et textures électroniques.
              Cette biographie fictive permet de vérifier la lecture, la place du globe et la
              présentation des informations déjà connues.
            </p>
            <small>{t("Source de la biographie")} · Texte fictif</small>
          </section>
          <ArtistRelationsView
            relations={{
              memberships: { items: [musician, external], total: 2 },
              credit_contributions: {
                tracks: { items: [], total: 0 },
                editions: {
                  items: [
                    {
                      reference: "release:@phemios/local/session",
                      title: "Horizons en studio",
                      roles: ["producer"],
                    },
                  ],
                  total: 1,
                },
              },
            }}
          />
        </ArtistOverview>
        <div class="section-heading">
          <h2>{t("Discographie")}</h2>
        </div>
        <div class="album-grid">
          {[1, 2, 3, 4, 5].map((n) => (
            <AlbumCardView
              href="#fictional"
              title={`Horizons ${n}`}
              year={2000 + n}
              discCount={n === 1 ? 3 : 1}
              artwork={
                <div class="artwork">
                  <span>Horizons {n}</span>
                </div>
              }
              actions={null}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
const meta = {
  title: "Catalog/ArtistOverview",
  component: Scene,
  render: (args) => <Scene {...args} />,
} satisfies Meta<typeof Scene>;
export default meta;
type Story = StoryObj<typeof meta>;
const check: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await waitFor(() =>
    expect(canvas.getByRole("img", { name: t("Globe du pays d’origine") })).toBeVisible(),
  );
  expect(canvas.queryByRole("combobox", { name: t("Pays") })).toBeNull();
  const flag = canvasElement.querySelector(".artist-country-flag")!;
  const country = canvas.getByText("France", { exact: true });
  const countryBox = country.getBoundingClientRect(),
    badge = flag.getBoundingClientRect();
  expect(flag).toHaveTextContent("🇫🇷");
  expect(getComputedStyle(flag).fontSize).toBe("20px");
  expect(badge.left).toBeGreaterThan(countryBox.right);
  const flagRise = (countryBox.top + countryBox.bottom - badge.top - badge.bottom) / 2;
  expect(flagRise).toBeCloseTo(1, 0);
  const countryRow = country.closest("dl > div")!;
  expect(countryRow.getBoundingClientRect().height).toBeCloseTo(
    countryRow.nextElementSibling!.getBoundingClientRect().height,
    0,
  );
  expect(canvas.queryByRole("button", { name: t("Agrandir le globe") })).toBeNull();
  expect(canvas.getByRole("img", { name: t("Globe du pays d’origine") })).not.toHaveAttribute(
    "tabindex",
    "0",
  );
  const intro = canvasElement.querySelector(".artist-introduction")!.getBoundingClientRect(),
    facts = canvasElement.querySelector(".artist-facts-card")!.getBoundingClientRect(),
    bio = canvasElement.querySelector(".biography")!.getBoundingClientRect(),
    grid = canvasElement.querySelector(".album-grid")!.getBoundingClientRect();
  expect(Math.abs(grid.right - intro.right)).toBeLessThan(1);
  expect(facts.right).toBeLessThanOrEqual(intro.right + 1);
  expect(facts.left).toBeGreaterThanOrEqual(intro.left - 1);
  if (intro.width > 780) expect(facts.left).toBeGreaterThan(bio.right);
  else expect(facts.top).toBeGreaterThan(bio.bottom);
  const members = canvas.getByText("Membres", { selector: "summary" });
  const contributions = canvas.getByText(/^Contributions aux éditions/, { selector: "summary" });
  await userEvent.click(members);
  await userEvent.click(contributions);
  expect(canvas.getByRole("link", { name: "Camille Laurent" })).toHaveAttribute(
    "href",
    "#/participations/artist%3A%40phemios%2Flocal%2Fcamille",
  );
  expect(canvas.getByRole("link", { name: "Alex Morgan" })).toHaveAttribute(
    "href",
    "#/participations/artist%3A%40phemios%2Flocal%2Fmbid%3A33333333-3333-4333-8333-333333333333",
  );
  expect(canvas.getByRole("link", { name: "Horizons en studio" })).toBeVisible();
  const images = canvas.getByRole("button", { name: t("Voir les images du dossier") }),
    relations = canvas.getByRole("link", { name: t("Explorer dans Relations") }),
    imagesBox = images.getBoundingClientRect(),
    relationsBox = relations.getBoundingClientRect();
  expect(imagesBox.top).toBeGreaterThan(
    contributions.parentElement!.getBoundingClientRect().bottom,
  );
  expect(relations).toHaveAttribute(
    "href",
    "#/relations?ref=artist%3A%40phemios%2Flocal%2Fhorizons",
  );
  const relationsIcon = relations.querySelector("svg")!.getBoundingClientRect(),
    imagesIcon = images.querySelector("svg")!.getBoundingClientRect(),
    relationsLabel = canvas.getByText(t("Explorer dans Relations")).getBoundingClientRect();
  expect(relationsIcon.right).toBeLessThan(relationsLabel.left);
  expect(relationsIcon.width).toBeCloseTo(imagesIcon.width, 0);
  expect(
    Math.abs(
      (relationsIcon.top + relationsIcon.bottom - relationsBox.top - relationsBox.bottom) / 2,
    ),
  ).toBeLessThan(1);
  if (Math.abs(relationsBox.top - imagesBox.top) < 1) {
    expect(relationsBox.left).toBeGreaterThan(imagesBox.right);
    expect(relationsBox.height).toBeCloseTo(imagesBox.height, 0);
  } else {
    expect(relationsBox.top).toBeGreaterThan(imagesBox.bottom);
  }
  for (const summary of [members, contributions]) {
    const panel = summary.parentElement!;
    const box = panel.getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(bio.bottom);
    expect(Math.abs(box.right - bio.right)).toBeLessThan(1);
    expect(getComputedStyle(panel).backdropFilter).toBe("blur(14px)");
  }
  expect(getComputedStyle(canvasElement.querySelector(".artist-facts-card")!).backdropFilter).toBe(
    "blur(14px)",
  );
  expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  canvasElement.dataset.artistOverviewChecked = "passed";
};
export const Person: Story = {
  play: async (context) => {
    await check(context);
    const c = within(context.canvasElement);
    expect(c.getByText(t("Décédé"))).toBeVisible();
    expect(c.getByText("1950-04-10")).toBeVisible();
    expect(c.getByText(t("Naissance"))).toBeVisible();
    expect(c.getByRole("link", { name: "example.org" })).toHaveAttribute(
      "href",
      "https://example.org/",
    );
  },
};
export const Group: Story = { args: { group: true }, play: check };
export const NoFolderImages: Story = {
  args: { noImages: true },
  play: ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole("button", {
      name: t("Voir les images du dossier"),
    });
    expect(trigger).toBeDisabled();
    expect(trigger).toHaveAttribute("title", t("Aucune image disponible pour cet artiste."));
    canvasElement.dataset.folderImagesChecked = "passed";
  },
};
export const Wide: Story = {
  ...Group,
  decorators: [
    (Story) => (
      <div class="artist-overview-wide">
        <Story />
      </div>
    ),
  ],
};
export const Narrow: Story = {
  ...Person,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
