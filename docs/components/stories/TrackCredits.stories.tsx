import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { TrackCreditsView } from "../../../src/components/TrackCreditsView";
import type { ExternalTrackCredit } from "../../../src/library/track-detail";
const credit = (role: string, artist_mbid: string, name: string): ExternalTrackCredit => ({
  reference: null,
  role,
  artist_mbid,
  name,
  source: "musicbrainz",
  attributes: [],
  fetched_at: 1700000000,
  role_id: null,
  relation_id: null,
  work: null,
});
const enriched = [
  {
    ...credit("instrument", "22222222-2222-4222-8222-222222222222", "Interprète"),
    reference: "artist:@phemios/local/player",
    credited_as: "Interprète invité",
    attributes: [{ id: null, name: "keyboard", value: null, credited_as: "electric piano" }],
  },
  credit(
    "producer",
    "33333333-3333-4333-8333-333333333333",
    "Productrice au nom particulièrement long pour vérifier le retour à la ligne",
  ),
  {
    ...credit("composer", "55555555-5555-4555-8555-555555555555", "Compositrice"),
    work: {
      mbid: "44444444-4444-4444-8444-444444444444",
      title: "Une composition aux horizons lointains",
    },
  },
];
const meta = {
  title: "Catalog/TrackCredits",
  component: TrackCreditsView,
  args: {
    credits: [
      { reference: "artist:local", name: "Ensemble Horizons", role: "main", source: "tags" },
    ],
    externalCredits: enriched,
  },
  render: (args) => (
    <section class="page">
      <h2>Crédits</h2>
      <TrackCreditsView {...args} />
    </section>
  ),
} satisfies Meta<typeof TrackCreditsView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Enriched: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText("Instrument · Claviers (electric piano)")).toBeVisible();
    expect(c.getByRole("link", { name: "Interprète invité" })).toHaveAttribute(
      "href",
      "#/artist/artist%3A%40phemios%2Flocal%2Fplayer",
    );
    expect(c.queryByRole("link", { name: /Productrice/ })).toBeNull();
    expect(c.getByText(/Productrice/)).toBeVisible();
    const sources = c.getAllByRole("link", { name: "MusicBrainz" });
    expect(sources).toHaveLength(3);
    expect(sources.map((link) => link.getAttribute("href"))).toEqual(
      expect.arrayContaining([
        "https://musicbrainz.org/artist/22222222-2222-4222-8222-222222222222",
        "https://musicbrainz.org/artist/33333333-3333-4333-8333-333333333333",
      ]),
    );
    for (const link of sources) {
      expect(link).toHaveAttribute("target", "_blank");
      const source = link.closest("small")!;
      const row = source.closest("li")!;
      const preceding = [...row.children].filter((child) => child !== source);
      expect(source.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        Math.max(...preceding.map((child) => child.getBoundingClientRect().bottom)) - 1,
      );
    }
    expect(c.getByText(/Une composition aux horizons lointains/)).toBeVisible();
    expect(c.queryByRole("link", { name: "Une composition aux horizons lointains" })).toBeNull();
    expect(c.getByRole("heading", { name: "Interprétation" })).toBeVisible();
    expect(c.getByRole("heading", { name: "Composition et œuvre" })).toBeVisible();
    expect(c.getByRole("heading", { name: "Production et son" })).toBeVisible();
    const local = c.getByText("Vérifier les crédits locaux");
    expect(c.queryByRole("link", { name: "Ensemble Horizons" })).toBeNull();
    await userEvent.click(local);
    expect(c.getByRole("link", { name: "Ensemble Horizons" })).toBeVisible();
    await userEvent.click(local);
    expect(c.getByText("Crédits enrichis")).toBeVisible();
    for (const row of canvasElement.querySelectorAll(".track-credit-list li")) {
      if (row.getClientRects().length === 0) continue;
      const box = row.getBoundingClientRect();
      for (const child of row.querySelectorAll("strong, small, .track-credit-role")) {
        const bounds = child.getBoundingClientRect();
        expect(bounds.left).toBeGreaterThanOrEqual(box.left - 1);
        expect(bounds.right).toBeLessThanOrEqual(box.right + 1);
      }
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
    }
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.trackCreditsChecked = "passed";
  },
};
export const Narrow = {
  ...Enriched,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
} satisfies Story;
export const CompactWork: Story = {
  args: { compact: true },
  play: ({ canvasElement }) => {
    const work = within(canvasElement).getByText(/Une composition aux horizons lointains/);
    const row = work.closest("li")!;
    const bounds = row.getBoundingClientRect();
    const line = work.getBoundingClientRect();
    expect(line.left).toBeCloseTo(bounds.left, 0);
    expect(line.right).toBeCloseTo(bounds.right, 0);
    const source = within(row).getByRole("link", { name: "MusicBrainz" });
    const sourceLine = source.closest("small")!.getBoundingClientRect();
    expect(sourceLine.left).toBeCloseTo(bounds.left, 0);
    expect(sourceLine.right).toBeCloseTo(bounds.right, 0);
    expect(sourceLine.top).toBeGreaterThanOrEqual(line.bottom - 1);
    canvasElement.dataset.compactWorkChecked = "passed";
  },
};

export const CompactWorkNarrow: Story = {
  ...CompactWork,
  decorators: Narrow.decorators,
};
export const NotEnriched: Story = {
  args: { externalCredits: [] },
  play: ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText("Aucun crédit enrichi disponible pour cet enregistrement.")).toBeVisible();
    expect(c.getByRole("link", { name: "Ensemble Horizons" })).toBeVisible();
    canvasElement.dataset.trackCreditsEmptyChecked = "passed";
  },
};
export const OlderEngine: Story = {
  args: { externalCredits: undefined },
  play: ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText("Mettez à jour Aède pour afficher les crédits enrichis.")).toBeVisible();
    expect(c.queryByText("Aucun crédit enrichi disponible pour cet enregistrement.")).toBeNull();
    canvasElement.dataset.trackCreditsOldChecked = "passed";
  },
};

export const Unresolved: Story = {
  args: {
    credits: [],
    externalCredits: [credit("session musician", "unresolved", "Interprète non identifié")],
  },
  play: ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText("Interprète non identifié")).toBeVisible();
    expect(c.getByText("session musician")).toBeVisible();
    expect(c.queryByRole("link")).toBeNull();
    canvasElement.dataset.trackCreditsUnresolvedChecked = "passed";
  },
};

export const WaitingForEnrichment: Story = {
  args: { externalCredits: [], creditStatus: "waiting" },
  play: ({ canvasElement }) => {
    expect(within(canvasElement).getByText(/Crédits pas encore récupérés/)).toHaveTextContent(
      "Récupérer les crédits",
    );
    canvasElement.dataset.creditStatusChecked = "passed";
  },
};
export const CompletedWithoutCredits: Story = {
  args: { externalCredits: [], creditStatus: "empty" },
  play: ({ canvasElement }) => {
    expect(
      within(canvasElement).getByText(
        "MusicBrainz n’a fourni aucun crédit pour cet enregistrement.",
      ),
    ).toBeVisible();
    canvasElement.dataset.creditStatusChecked = "passed";
  },
};

export const EditionWithoutCredits: Story = {
  args: { edition: true, credits: [], externalCredits: [], creditStatus: "empty" },
  play: ({ canvasElement }) => {
    expect(canvasElement.querySelector(".track-credits-view")).toBeNull();
    canvasElement.dataset.editionEmptyChecked = "passed";
  },
};
