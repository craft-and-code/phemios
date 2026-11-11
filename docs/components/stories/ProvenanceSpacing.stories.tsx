import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent } from "storybook/test";
import { For } from "solid-js";
import { SourceObservation } from "../../../src/components/CatalogueEvidenceView";
import type { Observation } from "../../../src/library/catalogue-evidence";
const claims: Observation[] = [
  {
    source: "musicbrainz",
    source_id: "edition-example",
    fetched_at: 1794000000,
    confidence: "identified",
    trusted: true,
    review: "accepted",
    identity_conflict: false,
    local_mbid: null,
    facts_truncated: false,
    differences: [],
    facts: {
      title: "Example edition",
      credits: [
        { name: "Example Artist", role: "producer", instruments: ["guitar", "keyboard"] },
        { name: "Another Contributor", role: "engineer", period: { began: "2001", ended: "2002" } },
      ],
    },
  },
  {
    source: "discogs",
    source_id: "123",
    fetched_at: 1794000000,
    confidence: "matched",
    score: 92,
    trusted: true,
    review: null,
    identity_conflict: false,
    local_mbid: null,
    facts_truncated: false,
    differences: [],
    facts: { title: "Example edition", year: 2001 },
  },
];
const meta = {
  title: "Data/ProvenanceSpacing",
  parameters: { layout: "padded" },
  render: () => (
    <section class="page album-page">
      <details class="catalogue-relation catalogue-evidence" open>
        <summary>Provenance de l’enrichissement</summary>
        <div class="provenance-records">
          <For each={claims}>{(claim) => <SourceObservation claim={claim} />}</For>
        </div>
      </details>
    </section>
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const NestedCredits: Story = {
  play: async ({ canvasElement }) => {
    const records = [
      ...canvasElement.querySelectorAll<HTMLDetailsElement>(".provenance-records > details"),
    ];
    await userEvent.click(records[0]!.querySelector("summary")!);
    expect(
      records[1]!.getBoundingClientRect().top - records[0]!.getBoundingClientRect().bottom,
    ).toBeGreaterThanOrEqual(11);
    for (const record of records)
      expect(record.scrollWidth).toBeLessThanOrEqual(record.clientWidth + 1);
    canvasElement.dataset.provenanceChecked = "passed";
  },
};
