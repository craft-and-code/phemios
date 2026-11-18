import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { MusicEntityView } from "../../../src/components/MusicEntityView";
import { CreditEditorPanel } from "../../../src/components/CreditEditorView";
import { RefreshButton } from "../../../src/components/RefreshButton";
import "../../../src/components/LibraryTools.css";
import { CreditJobProgress } from "../../../src/components/CreditJobProgress";
import type { Job } from "../../../src/library/jobs";
import { CollectionCreateView } from "../../../src/components/CollectionCreateView";
import { ContributorPortraitView } from "../../../src/components/ContributorPortraitView";
import { AlbumEditionCard } from "../../../src/components/AlbumEditionCard";
import type { PortraitAttribution } from "../../../src/library/music-entity";

export const Portrait: StoryObj = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = canvas.getByRole("heading", { name: "Camille Martin" });
    expect(canvas.queryByRole("button", { name: "Télécharger le portrait" })).toBeNull();
    expect(canvas.queryByRole("link", { name: "Rechercher sur Wikidata" })).toBeNull();
    const summary = canvas.getByText("Importer un portrait", { selector: "summary" });
    await userEvent.click(summary);
    const download = canvas.getByRole("button", { name: "Télécharger le portrait" });
    const search = canvas.getByRole("link", { name: "Rechercher sur Wikidata" });
    expect(download.closest("details")).toBe(summary.parentElement);
    expect(search.closest("details")).toBe(summary.parentElement);
    expect(summary.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      title.getBoundingClientRect().bottom,
    );
    expect(download.getBoundingClientRect().top).toBeGreaterThan(
      summary.getBoundingClientRect().bottom,
    );
    expect(search.getBoundingClientRect().height).toBeGreaterThanOrEqual(36);
    const arrow = getComputedStyle(search, "::after");
    expect(arrow.maskImage).not.toBe("none");
    expect(arrow.width).toBe(arrow.height);
    expect(arrow.marginInlineStart).toBe("0px");
    const gap = parseFloat(getComputedStyle(search).columnGap);
    expect(gap).toBeGreaterThanOrEqual(6);
    expect(gap).toBeLessThanOrEqual(8);
    const button = search.getBoundingClientRect();
    const label = search.querySelector("span")!.getBoundingClientRect();
    expect(label.top + label.height / 2).toBeCloseTo(button.top + button.height / 2, 0);
    const arrowMask = arrow.maskImage;
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Lien du fichier Wikimedia Commons" }),
      "https://commons.wikimedia.org/wiki/File:Portrait.jpg",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Importer" }));
    const portrait = await canvas.findByRole("img", { name: "Camille Martin" });
    expect(portrait).toBeVisible();
    expect(summary).not.toBeInTheDocument();
    expect(portrait.closest("figure")).toBe(title.nextElementSibling);
    expect(portrait.closest("details")).toBeNull();
    const source = canvas.getByRole("link", { name: "Portrait.jpg" });
    expect(getComputedStyle(source, "::after").maskImage).toBe(arrowMask);
    canvasElement.dataset.portraitChecked = "passed";
  },
  render: () => {
    const [credit, setCredit] = createSignal<PortraitAttribution | null>(null);
    return (
      <MusicEntityView
        kind="participations"
        entity={{ reference: "artist:example", title: "Camille Martin", mbid: null, groups: [] }}
        portrait={
          <ContributorPortraitView
            name="Camille Martin"
            attribution={credit()}
            image={
              credit()
                ? "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='208' height='216'%3E%3Crect width='208' height='216' fill='%23394743'/%3E%3Ccircle cx='104' cy='80' r='38' fill='%23b8c8bd'/%3E%3Ccircle cx='104' cy='204' r='76' fill='%23b8c8bd'/%3E%3C/svg%3E"
                : undefined
            }
            onImport={async () => {
              setCredit({
                title: "Portrait.jpg",
                author: "Photographe",
                source: "https://commons.wikimedia.org/wiki/File:Portrait.jpg",
                license: "CC BY-SA 4.0",
                license_url: "https://creativecommons.org/licenses/by-sa/4.0/",
              });
            }}
            onDownload={async () => {}}
          />
        }
      />
    );
  },
};

function Example() {
  const [scope, setScope] = createSignal("all");
  return (
    <>
      <MusicEntityView
        kind="work"
        entity={{
          reference: "work:suite",
          title: "Suite des brumes",
          mbid: null,
          groups: [
            {
              kind: "movements",
              total: 2,
              items: [
                { reference: "work:one", title: "I. Prélude", detail: "" },
                {
                  reference: "work:two",
                  title: "II. Mouvement dont le titre se prolonge sur écran étroit",
                  detail: "",
                },
              ],
            },
          ],
        }}
      />
      <div class="page">
        <div class="collection-dialog" style={{ width: "100%" }}>
          <CollectionCreateView
            source="local"
            name="Suite"
            freeze={false}
            busy={false}
            writable
            error=""
            onName={() => {}}
            onFreeze={() => {}}
            onClose={() => {}}
            onSave={() => {}}
            onClearError={() => {}}
            resultScope={{
              value: scope(),
              onChange: setScope,
              options: [
                { value: "all", label: "Tout" },
                { value: "albums", label: "Albums" },
                { value: "artists", label: "Artistes" },
                { value: "tracks", label: "Pistes" },
              ],
            }}
          />
        </div>
      </div>
    </>
  );
}

const meta = { title: "Catalog/MusicEntities", component: Example } satisfies Meta<typeof Example>;

export const EditionLinks: StoryObj<{ width: number }> = {
  args: { width: 600 },
  render: (args) => {
    const [year, setYear] = createSignal<number>();
    return (
      <article style={{ width: `${args.width}px`, "max-width": "100%" }}>
        <AlbumEditionCard
          title="Horizons"
          artist="Camille Martin"
          onYear={setYear}
          edition={{
            date: "1995-02",
            first_release: { date: "1987", source: "musicbrainz" },
            media: "CD",
            catalog_number: null,
            barcode: "0 72438 29616 2",
            release_mbid: "12345678-1234-1234-1234-123456789abc",
            release_group_mbid: "12345678-1234-1234-1234-123456789def",
            credits: [],
          }}
        />
        <output aria-label="Année demandée">{year()}</output>
      </article>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const [date, year] of [
      ["1987", "1987"],
      ["1995-02", "1995"],
    ] as const) {
      const button = canvas.getByRole("button", { name: date });
      await userEvent.click(button);
      expect(canvas.getByLabelText("Année demandée")).toHaveTextContent(year);
      expect(getComputedStyle(button, "::after").content).toBe("none");
    }
    expect(canvas.getByRole("link", { name: "0 72438 29616 2" })).toHaveAttribute(
      "href",
      "https://www.discogs.com/search/?type=release&barcode=072438296162&q=Horizons",
    );
    const offers = canvas.getByRole("link", { name: "Voir les CD en vente sur Discogs" });
    expect(new URL(offers.getAttribute("href")!).searchParams.get("q")).toBe(
      "Horizons Camille Martin",
    );
    expect(getComputedStyle(offers, "::after").maskImage).not.toBe("none");
    const edition = canvas.getByRole("link", { name: "Voir cette édition sur MusicBrainz" });
    const first = offers.getBoundingClientRect();
    const second = edition.getBoundingClientRect();
    const links = offers.parentElement!.getBoundingClientRect();
    expect(Math.abs(first.left - links.left)).toBeLessThan(1);
    expect(Math.abs(second.right - links.right)).toBeLessThan(1);
    const barcode = canvas.getByRole("link", { name: "0 72438 29616 2" }).getBoundingClientRect();
    expect(Math.abs(second.right - barcode.right)).toBeLessThan(1);
    if (second.top < first.bottom) {
      expect(second.left - first.right).toBeGreaterThanOrEqual(16);
    } else {
      expect(second.top - first.bottom).toBeGreaterThanOrEqual(8);
    }
    canvasElement.dataset.editionLinksChecked = "passed";
  },
};
export const EditionLinksNarrow: StoryObj<{ width: number }> = {
  ...EditionLinks,
  args: { width: 320 },
};
export default meta;
type Story = StoryObj<typeof meta>;

export const NavigationAndCollection: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("link", { name: "I. Prélude" })).toHaveAttribute(
      "href",
      "#/work/work%3Aone",
    );
    const trigger = c.getByRole("combobox", { name: "Résultats à inclure" });
    expect(trigger).toHaveTextContent("Tout");
    trigger.scrollIntoView({ block: "center" });
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    await userEvent.click(trigger);
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", { name: "Albums" }),
    );
    expect(trigger).toHaveTextContent("Albums");
    const name = c.getByRole("textbox", { name: "Nom" }).getBoundingClientRect();
    expect(trigger.getBoundingClientRect().top).toBeGreaterThan(name.bottom);
    const card = canvasElement.querySelector(".catalogue-relation")!;
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
    canvasElement.dataset.musicEntitiesChecked = "passed";
  },
};
export const Narrow: Story = {
  ...NavigationAndCollection,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const MemberParticipations: Story = {
  render: () => {
    const [offset, setOffset] = createSignal(0);
    const first = [
      { kind: "album" as const, reference: "release:complete", title: "Horizons", detail: "1987" },
      ...Array.from({ length: 49 }, (_, index) => ({
        kind: "track" as const,
        reference: `track:guest-${index}`,
        title: `Piste invitée ${index + 1}`,
        detail: "Album partagé",
      })),
    ];
    return (
      <MusicEntityView
        kind="participations"
        entity={{
          reference: "artist:camille",
          artist: "artist:camille",
          title: "Camille Laurent",
          mbid: "11111111-1111-4111-8111-111111111111",
          groups: [],
          participations: {
            offset: offset(),
            limit: 50,
            total: 51,
            items: offset()
              ? [
                  {
                    kind: "track",
                    reference: "track:guest-final",
                    title: "Dernière piste invitée",
                    detail: "Une autre édition",
                  },
                ]
              : first,
          },
        }}
        onOffset={setOffset}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const source = c.getByRole("link", { name: "MusicBrainz" });
    expect(source).toBeVisible();
    const relation = c.getByRole("link", { name: "Explorer dans Relations" });
    expect(source.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      relation.getBoundingClientRect().bottom,
    );
    expect(c.getByRole("link", { name: "Horizons" })).toHaveAttribute(
      "href",
      "#/album/release%3Acomplete",
    );
    expect(c.getByRole("link", { name: "Piste invitée 1" })).toHaveAttribute(
      "href",
      "#/track/track%3Aguest-0",
    );
    expect(c.getByRole("link", { name: "Voir la fiche de l’artiste" })).toHaveAttribute(
      "href",
      "#/artist/artist%3Acamille",
    );
    await userEvent.click(c.getByRole("button", { name: "Suivant" }));
    expect(c.getByRole("link", { name: "Dernière piste invitée" })).toBeVisible();
    expect(c.queryByRole("heading", { name: "Albums entièrement crédités" })).toBeNull();
    await userEvent.click(c.getByRole("button", { name: "Précédent" }));
    expect(c.getByRole("link", { name: "Horizons" })).toBeVisible();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.memberParticipationsChecked = "passed";
  },
};
export const MemberParticipationsNarrow: Story = {
  ...MemberParticipations,
  decorators: Narrow.decorators ?? [],
};

export const RecordingCredits: Story = {
  render: () => {
    const [job, setJob] = createSignal<Job>();
    const track = "track:session";
    return (
      <MusicEntityView
        kind="recording"
        entity={{
          reference: "recording:session",
          title: "Session",
          mbid: "11111111-1111-4111-8111-111111111111",
          isrc: "GB-ABC-23-12345",
          groups: [],
        }}
        recordingAlbum={{ reference: "release:session-first", title: "Horizons" }}
        recordingCredits={{
          reference: track,
          title: "Première édition",
          credits: [{ reference: "artist:camille", name: "Camille", role: "main", source: "tags" }],
          external_credits: [
            {
              reference: null,
              artist_mbid: "22222222-2222-4222-8222-222222222222",
              name: "Morgan",
              role: "composer",
              source: "musicbrainz",
              fetched_at: 1700000000,
              role_id: null,
              relation_id: null,
              work: { mbid: "33333333-3333-4333-8333-333333333333", title: "Suite" },
            },
          ],
        }}
        corrections={
          <CreditEditorPanel refresh={<RefreshButton busy={false} onRefresh={() => {}} />}>
            <p>Example editable recording credits</p>
          </CreditEditorPanel>
        }
        creditAction={
          <CreditJobProgress
            job={job()}
            onStart={() =>
              setJob({
                task_id: 1,
                reference: track,
                status: "running",
                progress: {
                  phase: "credits",
                  done: 1,
                  total: 2,
                  analyzed: 1,
                  reused: 0,
                  failed: 0,
                },
              })
            }
            onCancel={() => setJob({ task_id: 1, reference: track, status: "cancelled" })}
          />
        }
      />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const action = c.getByRole("button", { name: "Récupérer les crédits" });
    const contribution = c.getByRole("button", { name: "Contribuer à MusicBrainz" });
    expect(contribution.closest("section")).toBe(action.closest("section"));
    const left = contribution.getBoundingClientRect(),
      right = action.getBoundingClientRect();
    expect(left.width).toBeLessThan(300);
    if (Math.abs(left.top - right.top) < 1) {
      expect(right.left - left.right).toBeGreaterThanOrEqual(8);
      expect(left.height).toBeCloseTo(right.height, 0);
    } else {
      expect(right.top - left.bottom).toBeGreaterThanOrEqual(8);
      expect(right.left).toBeCloseTo(left.left, 0);
    }
    const isrc = c.getByRole("link", { name: "GB-ABC-23-12345" });
    expect(new URL(isrc.getAttribute("href")!).searchParams.get("query")).toBe("isrc:GBABC2312345");
    expect(isrc).toHaveAttribute("target", "_blank");
    expect(action.closest("section")?.querySelector("h2")).toHaveTextContent("Crédits");
    const album = c.getByRole("link", { name: "Ouvrir l’album Horizons" });
    const relations = c.getByRole("link", { name: "Explorer dans Relations" });
    expect(album).toHaveAttribute("href", "#/album/release%3Asession-first");
    const a = album.getBoundingClientRect(),
      b = relations.getBoundingClientRect();
    const row = album.parentElement!.getBoundingClientRect();
    if (Math.abs(a.top - b.top) < 1) {
      expect(a.right).toBeLessThan(b.left);
      expect(Math.abs(a.top + a.height / 2 - b.top - b.height / 2)).toBeLessThan(1);
    } else {
      expect(b.top - a.bottom).toBeGreaterThanOrEqual(8);
      expect(b.left).toBeCloseTo(a.left, 0);
    }
    expect(b.right).toBeLessThanOrEqual(row.right + 1);
    expect(c.getByRole("link", { name: "Première édition" })).toHaveAttribute(
      "href",
      "#/track/track%3Asession",
    );
    expect(c.getByText("Œuvre : Suite")).toBeVisible();
    await userEvent.click(c.getByText("Vérifier les crédits locaux"));
    expect(c.getByRole("link", { name: "Camille" })).toBeVisible();
    await userEvent.click(action);
    const cancel = c.getByRole("button", { name: "Annuler la recherche" });
    const activeLeft = contribution.getBoundingClientRect(),
      activeRight = cancel.getBoundingClientRect();
    if (activeRight.left > activeLeft.right) expect(activeRight.top).toBeCloseTo(activeLeft.top, 0);
    expect(c.getByRole("progressbar", { name: "Progression des crédits" })).toHaveAttribute(
      "value",
      "1",
    );
    await userEvent.click(c.getByRole("button", { name: "Annuler la recherche" }));
    expect(
      c.getByText("Recherche annulée. Les résultats enregistrés sont conservés."),
    ).toBeVisible();
    expect(c.getByText("Œuvre : Suite")).toBeVisible();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.recordingCreditsChecked = "passed";
  },
};
export const RecordingCreditsNarrow: Story = {
  ...RecordingCredits,
  decorators: Narrow.decorators ?? [],
};

export const RecordingIdentity: Story = {
  render: () => (
    <main class="recording-identity-host">
      <MusicEntityView
        kind="recording"
        entity={{
          reference: "recording:example",
          title: "Enregistrement",
          mbid: "11111111-1111-4111-8111-111111111111",
          isrc: "FRABC2600001",
          groups: [],
        }}
      />
    </main>
  ),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const isrc = canvas.getByRole("link", { name: "FRABC2600001" });
    const source = canvas.getByRole("link", { name: "MusicBrainz" }).closest("small")!;
    expect(canvas.getByRole("button", { name: "Contribuer à MusicBrainz" })).toBeVisible();
    expect(canvas.queryByRole("button", { name: "Récupérer les crédits" })).toBeNull();
    const gap =
      source.getBoundingClientRect().top - isrc.closest("p")!.getBoundingClientRect().bottom;
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(8);
    const article = isrc.closest("article")!;
    const content = article.getBoundingClientRect();
    const host = article.closest("main")!.getBoundingClientRect();
    expect(content.left - host.left).toBeCloseTo(host.right - content.right, 0);
    const style = getComputedStyle(article);
    const limit = parseFloat(style.maxInlineSize);
    expect(limit).toBeGreaterThan(0);
    expect(content.width).toBeCloseTo(Math.min(host.width, limit), 0);
    if (host.width >= 1150) expect(content.left - host.left).toBeGreaterThan(40);
    canvasElement.dataset.recordingIdentityChecked = "passed";
  },
};

export const RecordingIdentityNarrow: Story = {
  ...RecordingIdentity,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const UntrustedRecordingCredits: Story = {
  render: () => (
    <MusicEntityView
      kind="recording"
      entity={{
        reference: "recording:example",
        title: "Session",
        mbid: "11111111-1111-4111-8111-111111111111",
        groups: [],
      }}
      recordingCredits={{
        reference: "track:example",
        title: "Session",
        credits: [],
        credit_status: "untrusted",
      }}
    />
  ),
  play: ({ canvasElement }) => {
    expect(
      within(canvasElement).queryByRole("button", { name: "Contribuer à MusicBrainz" }),
    ).toBeNull();
    canvasElement.dataset.untrustedRecordingChecked = "passed";
  },
};
