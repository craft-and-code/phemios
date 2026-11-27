import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within } from "storybook/test";
import { PreferredEditionView } from "../../../src/components/PreferredEditionView";
import { ActionButton } from "../../../src/components/ActionButton";
import { AlbumEditionDetails } from "../../../src/components/AlbumEditionDetails";
import type { AlbumEdition } from "../../../src/library/album-edition";
import type { ExternalTrackCredit } from "../../../src/library/track-detail";

function person(role: string, name: string): ExternalTrackCredit {
  return {
    role,
    name,
    source: "musicbrainz",
    reference: null,
    artist_mbid: "",
    attributes: [],
    fetched_at: 1700000000,
    role_id: null,
    relation_id: null,
    work: null,
  };
}
const edition: AlbumEdition = {
  date: "2018-03-14",
  first_release: { date: "1981-07", source: "musicbrainz" },
  media: "CD",
  catalog_number: "HC-102",
  barcode: "0888072015200",
  release_mbid: "11111111-1111-4111-8111-111111111111",
  release_group_mbid: null,
  credit_status: "credited",
  credits: [
    { name: "Crédit du livret", role: "producer", source: "tags", reference: "artist:local" },
  ],
  external_credits: [
    {
      ...person("vocal", "Camille Laurent"),
      reference: "artist:camille-laurent",
      artist_mbid: "22222222-2222-4222-8222-222222222222",
    },
    person("instrument", "Sofia Torres"),
    person("composer", "Louis Fournier"),
    person("producer", "Alice Moreau"),
    person("mastering engineer", "Alex Morgan"),
    person("photography", "Noa Vidal"),
  ],
};
function Example(props: {
  localOnly?: boolean;
  singleCredit?: boolean;
  noBarcode?: boolean;
  missing?: boolean;
  preferredLayout?: boolean;
}) {
  const reference = "release:story-album";
  const detail = () => ({
    reference,
    release_group: "release_group:story-group",
    edition: props.localOnly
      ? { ...edition, external_credits: [], credit_status: "waiting" }
      : props.singleCredit
        ? { ...edition, external_credits: edition.external_credits?.slice(0, 1) ?? [] }
        : props.noBarcode
          ? { ...edition, barcode: null }
          : edition,
  });
  return (
    <main class="page">
      <AlbumEditionDetails
        reference={reference}
        title="Horizons"
        artist="Camille Laurent"
        onYear={() => {}}
        detail={props.missing ? undefined : detail()}
        editionActions={
          props.preferredLayout ? (
            <PreferredEditionView
              value="standard"
              options={[
                { value: "standard", label: "Horizons · 2018 · FLAC" },
                { value: "collector", label: "Horizons · 2020 · APE" },
              ]}
              onChange={() => {}}
              comparison={
                <ActionButton type="button" icon="edition-compare">
                  Comparer les éditions
                </ActionButton>
              }
            />
          ) : undefined
        }
      />
    </main>
  );
}

const meta = { title: "Catalog/AlbumEdition", component: Example } satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Credits: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(
      canvas.queryByRole("link", { name: "Voir les autres éditions de cet album" }),
    ).toBeNull();
    const relations = canvas.getByRole("link", { name: "Explorer dans Relations" });
    expect(relations).toHaveClass("phemios-button");
    expect(relations.querySelector("svg")).not.toBeNull();
    const contribution = canvas.getByRole("button", { name: "Contribuer à MusicBrainz" });
    const actions = relations.parentElement!.getBoundingClientRect();
    const card = canvasElement.querySelector(".album-edition-card")!.getBoundingClientRect();
    const link = relations.getBoundingClientRect(),
      button = contribution.getBoundingClientRect();
    expect(actions.top).toBeGreaterThanOrEqual(card.bottom);
    expect(actions.right).toBeCloseTo(card.right, 0);
    expect(link.left).toBeCloseTo(card.left, 0);
    expect(Math.abs(link.height - button.height)).toBeLessThan(1);
    if (actions.width >= 500) {
      expect(button.right).toBeCloseTo(card.right, 0);
      expect(link.right).toBeLessThan(button.left);
      expect(link.top).toBeCloseTo(button.top, 0);
    }
    expect(canvas.getByText("1981-07")).toBeVisible();
    expect(canvas.getByText("2018-03-14")).toBeVisible();
    expect(canvas.getByRole("heading", { name: "Visuels" })).toBeVisible();
    expect(
      canvas.getByRole("link", { name: "Voir cette édition sur MusicBrainz" }),
    ).toHaveAttribute(
      "href",
      "https://musicbrainz.org/release/11111111-1111-4111-8111-111111111111",
    );
    expect(canvas.queryByText("Crédit du livret")).not.toBeInTheDocument();
    expect(canvas.queryByText("Vérifier les crédits locaux")).not.toBeInTheDocument();
    expect(canvas.queryByRole("heading", { name: "Crédits de l’édition" })).toBeNull();
    expect(canvas.queryByRole("button", { name: "Récupérer les crédits" })).toBeNull();
    expect(canvas.getByRole("link", { name: "Camille Laurent" })).toBeVisible();
    const creditRows = canvasElement.querySelectorAll(".credit-poster .track-credit-list > li");
    expect(creditRows.length).toBeGreaterThan(0);
    for (const row of creditRows) {
      expect(getComputedStyle(row).borderBottomWidth).toBe(row.nextElementSibling ? "1px" : "0px");
    }
    const sections = [...canvasElement.querySelectorAll(".credit-billing")];
    for (const section of sections) {
      const title = section.querySelector("h3")!.getBoundingClientRect();
      const list = section.querySelector("ul")!.getBoundingClientRect();
      expect(list.top - title.bottom).toBeGreaterThanOrEqual(4);
      expect(list.top - title.bottom).toBeLessThanOrEqual(5);
      expect(Math.abs(title.left - list.left)).toBeLessThan(1);
    }
    const poster = canvasElement.querySelector(".credit-poster")!.getBoundingClientRect();
    const columns = new Set(
      sections.map((section) => Math.round(section.getBoundingClientRect().left)),
    ).size;
    if (poster.width >= 240) expect(poster.height).toBeLessThanOrEqual(columns > 1 ? 290 : 530);
    for (const row of creditRows) {
      const bounds = row.getBoundingClientRect();
      expect(bounds.right).toBeLessThanOrEqual(poster.right);
      expect(bounds.bottom).toBeLessThanOrEqual(poster.bottom);
    }
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.editionChecked = "passed";
  },
};
export const SingleCredit: Story = {
  args: { singleCredit: true },
  play: ({ canvasElement }) => {
    const rows = canvasElement.querySelectorAll(".credit-poster .track-credit-list > li");
    expect(rows).toHaveLength(1);
    expect(getComputedStyle(rows[0]!).borderBottomWidth).toBe("0px");
    canvasElement.dataset.editionChecked = "passed";
  },
};
export const Narrow: Story = {
  ...Credits,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const ColumnBoundary: Story = {
  ...Credits,
  decorators: [
    (Story) => (
      <div style={{ width: "640px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const NoEnrichedCredits: Story = {
  args: { localOnly: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByText("Crédit du livret")).not.toBeInTheDocument();
    expect(canvas.queryByText("Crédits locaux")).not.toBeInTheDocument();
    expect(canvas.queryByRole("heading", { name: "Crédits de l’édition" })).toBeNull();
    expect(canvas.queryByRole("button", { name: "Récupérer les crédits" })).toBeNull();
    expect(canvas.queryByText("Crédits de l’édition à récupérer.")).toBeNull();
    expect(canvas.getByText("1981-07")).toBeVisible();
    expect(canvasElement.querySelector(".credit-poster")).toBeNull();
    canvasElement.dataset.editionChecked = "passed";
  },
};

export const NoBarcode: Story = {
  args: { noBarcode: true },
  play: ({ canvasElement }) => {
    const c = within(canvasElement);
    const offers = c.getByRole("link", { name: "Voir les CD en vente sur Discogs" });
    expect(new URL(offers.getAttribute("href")!).searchParams.get("q")).toBe(
      "Horizons Camille Laurent",
    );
    expect(c.getByRole("link", { name: "Voir cette édition sur MusicBrainz" })).toBeVisible();
    expect(c.queryByText("Code-barres")).toBeNull();
    canvasElement.dataset.editionChecked = "passed";
  },
};

export const WithoutEdition: Story = {
  args: { missing: true },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const relations = canvas.getByRole("link", { name: "Explorer dans Relations" });
    expect(relations).toHaveClass("phemios-button");
    expect(canvas.queryByRole("button", { name: "Contribuer à MusicBrainz" })).toBeNull();
    expect(canvas.queryByRole("heading", { name: "Édition" })).toBeNull();
    canvasElement.dataset.editionChecked = "passed";
  },
};

export const EditionActionsAboveCard: Story = {
  args: { preferredLayout: true },
  play: ({ canvasElement }) => {
    const view = within(canvasElement);
    expect(view.queryByRole("link", { name: "Voir les autres éditions de cet album" })).toBeNull();
    const select = view.getByRole("combobox", { name: "Édition à lire par défaut" });
    const compare = view.getByRole("button", { name: "Comparer les éditions" });
    const card = canvasElement.querySelector(".album-edition-card")!.getBoundingClientRect();
    const selectRect = select.getBoundingClientRect();
    const compareRect = compare.getBoundingClientRect();
    expect(select).toHaveTextContent("Horizons · 2018 · FLAC");
    expect(selectRect.bottom).toBeLessThan(card.top);
    expect(compareRect.bottom).toBeLessThan(card.top);
    expect(Math.abs(card.left - selectRect.left)).toBeLessThan(1);
    expect(selectRect.right).toBeLessThanOrEqual(card.right + 1);
    expect(compareRect.right).toBeLessThanOrEqual(card.right + 1);
    canvasElement.dataset.editionActionsChecked = "passed";
  },
};
