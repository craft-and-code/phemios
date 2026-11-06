import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { AlbumCreditCoverage } from "../../../src/components/AlbumCreditCoverage";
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
function Example(props: { localOnly?: boolean; coverage?: boolean; singleCredit?: boolean }) {
  const reference = "release:story-album";
  const detail = () => ({
    reference,
    edition: props.localOnly
      ? { ...edition, external_credits: [], credit_status: "waiting" }
      : props.coverage
        ? {
            ...edition,
            credit_coverage: {
              recordings: {
                total: 8,
                credited: 3,
                empty: 2,
                waiting: 1,
                untrusted: 1,
                unidentified: 1,
              },
              edition_status: "waiting",
              manual_edition_credits: 2,
            },
          }
        : props.singleCredit
          ? { ...edition, external_credits: edition.external_credits?.slice(0, 1) ?? [] }
          : edition,
  });
  return (
    <main class="page">
      <AlbumEditionDetails
        reference={reference}
        title="Horizons"
        artist="Camille Laurent"
        onYear={() => {}}
        detail={detail()}
      />
      <AlbumCreditCoverage reference={reference} detail={detail()} />
    </main>
  );
}

const meta = { title: "Catalog/AlbumEdition", component: Example } satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Credits: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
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
    const poster = canvasElement.querySelector(".credit-poster")!.getBoundingClientRect();
    expect(poster.height).toBeLessThanOrEqual(poster.width >= 560 ? 270 : 510);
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

export const CreditCoverage: Story = {
  args: { coverage: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const summary = canvas.getByText("Couverture des crédits · 3 sur 8 avec crédits");
    const titleRange = canvasElement.ownerDocument.createRange();
    titleRange.selectNodeContents(summary);
    expect(
      titleRange.getBoundingClientRect().left - summary.getBoundingClientRect().left,
    ).toBeGreaterThan(14);
    await userEvent.click(summary);
    expect(canvas.getByText("Enregistrements distincts")).toBeVisible();
    expect(canvas.getByText("Recherche terminée sans crédit · 2")).toBeVisible();
    expect(canvas.getByText("Édition · Recherche à faire")).toBeVisible();
    expect(canvas.getByText("Crédits d’édition ajoutés manuellement : 2")).toBeVisible();
    canvasElement.dataset.creditCoverageChecked = "passed";
  },
};
