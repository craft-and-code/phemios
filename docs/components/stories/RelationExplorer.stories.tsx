import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { CatalogSearch } from "../../../src/components/CatalogSearch";
import { RelationExplorerView } from "../../../src/components/RelationExplorerView";
import { RelationAnnotationRow } from "../../../src/components/RelationAnnotationRow";
import { RelationStart } from "../../../src/components/RelationStart";
import { relationsLink } from "../../../src/library/relation-browser";
import { createRelationSearch } from "../../../src/library/relation-search";
import type { RelationBrowser } from "../../../src/library/relation-browser";

const track = { reference: "track:marée", title: "Marée haute", detail: "Horizons" };
const root: RelationBrowser = {
  reference: "artist:les heures bleues",
  title: "Les Heures Bleues",
  truncated: false,
  items: [
    {
      reference: "artist:camille",
      title: "Camille Laurent",
      reason: "collaborators",
      detail: "Claviers",
      source: "musicbrainz",
      evidence: [track],
    },
    {
      reference: "release:horizons",
      title: "Horizons",
      reason: "discography",
      detail: "CD · 1987",
      source: null,
      evidence: [],
    },
    {
      reference: "artist:noah",
      title: "Noah Rivière",
      reason: "members",
      detail: "Guitare · 1985–1994",
      source: "musicbrainz",
      evidence: [],
    },
    {
      reference: "release:traversees",
      title: "Traversées",
      reason: "discography",
      detail: "CD · 1991",
      source: null,
      evidence: [],
    },
  ],
};
function Example(props: { trackFocus?: boolean }) {
  const [mode, setMode] = createSignal<"summary" | "map">("summary");
  const [focus, setFocus] = createSignal<RelationBrowser>(
    props.trackFocus ? { ...track, items: root.items, truncated: false } : root,
  );
  return (
    <RelationExplorerView
      entity={focus()}
      trail={[root]}
      mode={mode()}
      onMode={setMode}
      onSelect={(reference) =>
        setFocus(
          reference === root.reference
            ? root
            : {
                ...(reference === track.reference
                  ? track
                  : { reference, title: "Camille Laurent" }),
                items: [],
                truncated: false,
              },
        )
      }
    />
  );
}
const meta = {
  title: "Catalog/RelationExplorer",
  component: Example,
  decorators: [
    (Story) => (
      <section class="relations-page">
        <Story />
      </section>
    ),
  ],
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Explore: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(getComputedStyle(canvasElement.querySelector(".relations-page")!).userSelect).toBe(
      "none",
    );
    expect(canvas.getByRole("heading", { name: "Collaborations" })).toBeVisible();
    const detail = canvas.getByRole("link", { name: "Ouvrir la fiche" });
    expect(detail.getBoundingClientRect().height).toBeGreaterThanOrEqual(38);
    const evidence = canvas.getByRole("link", { name: "Marée haute · Horizons" });
    expect(evidence).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Carte" }));
    expect(canvas.getByRole("button", { name: "Carte" })).toHaveAttribute("aria-pressed", "true");
    const map = canvas.getByRole("region", { name: "Carte des relations" });
    const neighbour = within(map).getByRole("link", { name: /Camille Laurent/ });
    const centre = within(map).getByText("Les Heures Bleues");
    expect(neighbour).toBeVisible();
    expect(centre).toBeVisible();
    const box = map.getBoundingClientRect();
    const focus = centre.getBoundingClientRect();
    expect(Math.abs(focus.x + focus.width / 2 - (box.x + box.width / 2))).toBeLessThan(2);
    await userEvent.click(neighbour);
    expect(canvas.getByRole("heading", { name: "Camille Laurent" })).toBeVisible();
    await userEvent.click(canvas.getByRole("link", { name: "Les Heures Bleues" }));

    expect(
      canvas.getByRole("link", { name: "Marée haute · Horizons", hidden: true }),
    ).not.toBeVisible();
    const summary = canvas.getByText("Relations et sources");
    const titleRange = canvasElement.ownerDocument.createRange();
    titleRange.selectNodeContents(summary);
    expect(
      titleRange.getBoundingClientRect().left - summary.getBoundingClientRect().left,
    ).toBeGreaterThan(14);
    await userEvent.click(summary);
    await userEvent.click(canvas.getByRole("link", { name: "Marée haute · Horizons" }));
    expect(canvas.getByRole("heading", { name: "Marée haute" })).toBeVisible();
    await userEvent.click(canvas.getByRole("link", { name: "Les Heures Bleues" }));
    expect(canvas.getByRole("heading", { name: "Les Heures Bleues" })).toBeVisible();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.relationExplorerChecked = "passed";
  },
};
export const Narrow: Story = {
  ...Explore,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const BottomSpace: Story = {
  render: () => (
    <main style={{ height: "180px" }}>
      <section class="page result-page relations-page">
        <Example trackFocus />
      </section>
    </main>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const main = canvasElement.querySelector("main")!;
    const content = main.querySelector(".relation-explorer")!;
    const check = () => {
      expect(main.scrollHeight).toBeGreaterThan(main.clientHeight);
      const contentBottom = content.getBoundingClientRect().bottom;
      expect(
        main.scrollHeight - (contentBottom - main.getBoundingClientRect().top + main.scrollTop),
      ).toBeCloseTo(24, 0);
    };
    expect(canvas.getByRole("heading", { name: "Marée haute" })).toBeVisible();
    check();
    await userEvent.click(canvas.getByRole("button", { name: "Carte" }));
    check();
    await userEvent.click(canvas.getByText("Relations et sources"));
    check();
    canvasElement.dataset.relationBottomChecked = "passed";
  },
};

function StartingPointsExample() {
  const search = createRelationSearch(
    () => [
      {
        source: "server",
        session: {
          server: "https://aede.invalid",
          account: { id: "story", username: "story", role: "user" },
        },
      },
    ],
    async (path, input) => {
      if (path.endsWith("/status")) return { capabilities: ["global_search_v1"] };
      const match = input.q?.toLowerCase() === "alex";
      const page = (reference: string, title: string) => ({
        offset: 0,
        limit: Number(input.limit),
        total: match ? 1 : 0,
        items: match ? [{ reference, title, detail: "", release: null }] : [],
      });
      return {
        q: input.q,
        kind: input.kind,
        scanned_at: 0,
        catalog_revision: "story",
        groups: {
          artists: page("artist:alex", "Alex Thomas"),
          albums: page("release:alex", "Alex"),
          tracks: page("track:alex", "Alex"),
          collections: { ...page("", ""), total: 0, items: [] },
        },
      };
    },
  );
  return (
    <RelationStart
      query={search.query()}
      onInput={search.setQuery}
      onSearch={search.submit}
      loading={search.loading()}
      results={search.results()}
      error={search.error()}
      truncated={search.truncated()}
      points={[
        root,
        { reference: "artist:camille", title: "Camille Laurent" },
        {
          reference: "artist:long",
          title: "Un ensemble au nom assez long pour passer à la ligne",
        },
      ].map((point) => ({ href: relationsLink(point.reference), label: point.title }))}
    />
  );
}

export const StartingPoints: Story = {
  decorators: Narrow.decorators ?? [],
  render: () => <StartingPointsExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = canvas.getByRole("navigation", { name: "Artistes de départ proposés" });
    const links = within(group).getAllByRole("link");
    expect(links[1]).toHaveAttribute("href", "#/relations?ref=artist%3Acamille");
    expect(links[2]!.getBoundingClientRect().top).toBeGreaterThan(
      links[0]!.getBoundingClientRect().top,
    );
    for (const link of links) {
      if (matchMedia("(any-pointer: coarse)").matches)
        expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      expect(link.getBoundingClientRect().right).toBeLessThanOrEqual(
        group.getBoundingClientRect().right + 1,
      );
    }

    const field = canvas.getByRole<HTMLInputElement>("searchbox", { name: "Point de départ" });
    expect(getComputedStyle(canvasElement.querySelector(".relations-page")!).userSelect).toBe(
      "none",
    );
    expect(getComputedStyle(field).userSelect).toBe("text");
    const search = canvas.getByRole("button", { name: "Rechercher" });
    expect(search).toBeDisabled();
    const buttonBounds = search.getBoundingClientRect();
    const fieldBounds = field.getBoundingClientRect();
    if (matchMedia("(any-pointer: coarse)").matches)
      expect(buttonBounds.height).toBeGreaterThanOrEqual(44);
    else expect(buttonBounds.height).toBeLessThanOrEqual(38);
    expect(
      Math.abs(buttonBounds.y + buttonBounds.height / 2 - (fieldBounds.y + fieldBounds.height / 2)),
    ).toBeLessThan(2);
    await fireEvent.compositionStart(field);
    await fireEvent.input(field, { target: { value: "Al" }, isComposing: true });
    expect(group).toBeVisible();
    expect(search).toBeDisabled();
    await fireEvent.input(field, { target: { value: "Alex" }, isComposing: true });
    await fireEvent.compositionEnd(field, { data: "Alex" });
    expect(search).toBeEnabled();
    await userEvent.type(field, "{End} Thomas");
    await userEvent.dblClick(field);
    expect(field.value.slice(field.selectionStart!, field.selectionEnd!)).toBe("Alex Thomas");
    await userEvent.keyboard("Alex");
    expect(field).toHaveValue("Alex");
    expect(group).not.toBeInTheDocument();
    await canvas.findByRole("link", { name: "Alex Thomas · Artiste" });
    expect(canvas.getByRole("link", { name: "Alex · Album" })).toHaveAttribute(
      "href",
      "#/relations?ref=release%3Aalex",
    );
    expect(canvas.getByRole("link", { name: "Alex · Piste" })).toBeVisible();

    await userEvent.type(field, "{End}y");
    expect(canvas.queryByRole("link", { name: "Alex Thomas · Artiste" })).toBeNull();
    expect(await canvas.findByText("Aucun résultat.")).toBeVisible();
    await userEvent.clear(field);
    expect(canvas.getByRole("navigation", { name: "Artistes de départ proposés" })).toBeVisible();

    await userEvent.type(field, "Alex{enter}");
    const hit = await canvas.findByRole("link", { name: "Alex Thomas · Artiste" });
    expect(hit.getBoundingClientRect().right).toBeLessThanOrEqual(
      field.closest(".relation-picker")!.getBoundingClientRect().right + 1,
    );
    const url = window.location.href;
    try {
      await userEvent.click(hit);
      expect(window.location.hash).toBe("#/relations?ref=artist%3Aalex");
    } finally {
      window.history.replaceState(null, "", url);
    }
    canvasElement.dataset.relationExplorerChecked = "passed";
  },
};

export const StartingPointsWide: Story = {
  render: () => (
    <>
      <StartingPointsExample />
      <CatalogSearch value="" onInput={() => {}} />
    </>
  ),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByRole("searchbox", { name: "Point de départ" });
    const global = canvas.getByRole("searchbox", { name: "Rechercher dans toutes les sources" });
    const picker = field.closest(".relation-picker")!.getBoundingClientRect();
    const fieldFrame = field.closest("form")!.getBoundingClientRect();
    const globalFrame = global.closest("form")!.getBoundingClientRect();
    const suggestions = canvas
      .getByRole("navigation", { name: "Artistes de départ proposés" })
      .getBoundingClientRect();
    expect(picker.width).toBeCloseTo(560, 0);
    expect(fieldFrame.width).toBeCloseTo(picker.width, 0);
    expect(fieldFrame.height).toBeCloseTo(globalFrame.height, 0);
    expect(fieldFrame.left).toBeCloseTo(suggestions.left, 0);
    expect(suggestions.top - fieldFrame.bottom).toBeCloseTo(12, 0);
    const icon = canvas.getByRole("button", { name: "Rechercher" }).querySelector("svg")!;
    const iconBox = icon.getBoundingClientRect();
    const rightInset = fieldFrame.right - (iconBox.left + iconBox.width / 2);
    expect(Math.abs(rightInset - fieldFrame.height / 2)).toBeLessThan(1);
    expect(iconBox.top + iconBox.height / 2 - fieldFrame.top).toBeCloseTo(fieldFrame.height / 2, 0);
    canvasElement.dataset.relationStartWideChecked = "passed";
  },
};

export const LoadingStartingPoints: Story = {
  decorators: Narrow.decorators ?? [],
  render: () => {
    const [points, setPoints] = createSignal<readonly { href: string; label: string }[]>([]);
    return (
      <>
        <RelationStart
          query=""
          onInput={() => {}}
          onSearch={() => {}}
          points={points()}
          results={[]}
          loading={!points().length}
          error=""
          truncated={false}
        />
        <button
          type="button"
          onClick={() => setPoints([{ href: relationsLink(root.reference), label: root.title }])}
        >
          Terminer le chargement
        </button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("status", { name: "Chargement des artistes…" })).toBeVisible();
    expect(canvas.queryByText("Aucun artiste disponible.")).not.toBeInTheDocument();
    const field = canvas.getByRole("searchbox", { name: "Point de départ" });
    const before = field.getBoundingClientRect();
    await userEvent.click(canvas.getByRole("button", { name: "Terminer le chargement" }));
    const group = canvas.getByRole("navigation", { name: "Artistes de départ proposés" });
    const link = within(group).getByRole("link", { name: root.title });
    expect(link).toHaveAttribute("href", relationsLink(root.reference));
    expect(link.getBoundingClientRect().right).toBeLessThanOrEqual(
      group.getBoundingClientRect().right + 1,
    );
    expect(field.getBoundingClientRect().top).toBeCloseTo(before.top, 0);
    expect(
      canvas.queryByRole("status", { name: "Chargement des artistes…" }),
    ).not.toBeInTheDocument();
    canvasElement.dataset.relationStartingPointsLoaded = "passed";
  },
};

export const LoadingBelowResults: Story = {
  decorators: Narrow.decorators ?? [],
  render: () => {
    const [loading, setLoading] = createSignal(false);
    const [secondResult, setSecondResult] = createSignal(false);
    return (
      <main>
        <section class="page result-page relations-page">
          <RelationStart
            query="Alex"
            onInput={() => {}}
            onSearch={() => setLoading(true)}
            points={[]}
            results={[
              { href: relationsLink("artist:alex"), label: "Alex Thomas · Artiste" },
              ...(secondResult()
                ? [{ href: relationsLink("release:alex"), label: "Alex · Album" }]
                : []),
            ]}
            loading={loading()}
            error=""
            truncated
          />
          <button
            type="button"
            onClick={() => {
              setSecondResult(true);
              setLoading(false);
            }}
          >
            Charger le second résultat
          </button>
        </section>
      </main>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const results = canvas.getByRole("navigation", { name: "Résultats de recherche" });
    const before = results.getBoundingClientRect();
    const hint = canvas.getByText("Affinez la recherche pour voir d’autres résultats.");
    const hintTop = hint.getBoundingClientRect().top;
    await userEvent.click(canvas.getByRole("button", { name: "Rechercher" }));
    const loader = await canvas.findByRole("status", { name: "Chargement…" });
    expect(results.getBoundingClientRect().top).toBeCloseTo(before.top, 0);
    expect(hint.getBoundingClientRect().top).toBeCloseTo(hintTop, 0);
    expect(loader.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      hint.getBoundingClientRect().bottom,
    );
    const firstLink = within(results).getByRole("link", { name: "Alex Thomas · Artiste" });
    firstLink.focus();
    fireEvent.click(canvas.getByRole("button", { name: "Charger le second résultat" }));
    expect(within(results).getByRole("link", { name: "Alex · Album" })).toBeVisible();
    expect(within(results).getByRole("link", { name: "Alex Thomas · Artiste" })).toBe(firstLink);
    expect(firstLink).toHaveFocus();
    canvasElement.dataset.relationLoaderChecked = "passed";
  },
};

export const RelationshipAnnotation: Story = {
  decorators: Narrow.decorators ?? [],
  render: () => (
    <RelationAnnotationRow
      edge={{
        id: "0123456789abcdef",
        kind: "credit:producer",
        provenance: "musicbrainz",
        from: { reference: "artist:camille", title: "Camille Laurent" },
        to: { reference: "release:horizons", title: "Horizons" },
        began: null,
        ended: null,
        annotation: { note: "Vérifier le livret.", tags: ["Studio"] },
      }}
      vocabulary={["Studio", "Livret", "À vérifier"]}
      writable
      save={async (expected, value) => {
        expect(expected).toEqual({ note: "Vérifier le livret.", tags: ["Studio"] });
        expect(value).toEqual({ note: "Vérifier le livret.", tags: ["Studio", "Livret"] });
        return value;
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Modifier les étiquettes et notes" }));
    expect(canvas.getByText(/Les étiquettes sont enregistrées avec les notes/)).toBeVisible();
    const quick = canvas.getByRole("group", { name: "Accès rapide aux étiquettes" });
    expect(within(quick).getByRole("button", { name: "Studio" })).toBeDisabled();
    expect(within(quick).getByRole("button", { name: "Livret" })).toBeVisible();
    await userEvent.type(canvas.getByRole("combobox", { name: "Étiquettes" }), "Liv");
    const suggestions = await canvas.findByRole("listbox", {
      name: "Étiquettes enregistrées proposées",
    });
    expect(within(suggestions).queryByRole("option", { name: "Studio" })).toBeNull();
    await userEvent.click(within(suggestions).getByRole("option", { name: "Livret" }));
    const save = canvas.getByRole("button", { name: "Enregistrer" });
    await waitFor(() => expect(save).toBeEnabled());
    const saveBox = save.getBoundingClientRect();
    const cancelBox = canvas.getByRole("button", { name: "Annuler" }).getBoundingClientRect();
    const noteBox = canvasElement.querySelector(".note-editor")!.getBoundingClientRect();
    expect(saveBox.top - noteBox.bottom).toBeCloseTo(20, 0);
    expect(cancelBox.left - saveBox.right).toBeCloseTo(12, 0);
    expect(cancelBox.top).toBeCloseTo(saveBox.top, 0);
    await userEvent.click(save);
    const tags = await canvas.findByRole("group", { name: "Étiquettes enregistrées" });
    expect(within(tags).getByText("Livret")).toBeVisible();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.relationAnnotationsChecked = "passed";
  },
};

export const RelationshipAnnotationList: Story = {
  decorators: Narrow.decorators ?? [],
  render: () => (
    <details class="catalogue-relation relation-annotations" open>
      <summary>Notes et étiquettes des liens</summary>
      {["Les Heures Bleues", "Horizons"].map((title) => (
        <RelationAnnotationRow
          edge={{
            id: title,
            kind: "credit:producer",
            provenance: "musicbrainz",
            from: { reference: "artist:camille", title: "Camille Laurent" },
            to: { reference: "recording:maree", title },
            began: null,
            ended: null,
            annotation: null,
          }}
          vocabulary={[]}
          writable
          save={async (_, value) => value}
        />
      ))}
    </details>
  ),
  play: ({ canvasElement }) => {
    const [first, last] = [...canvasElement.querySelectorAll(".relation-annotation-row")];
    const summary = canvasElement.querySelector("summary")!.getBoundingClientRect();
    const panel = last!.parentElement!.getBoundingClientRect();
    const lastHeading = last!.querySelector("h3")!.parentElement!.getBoundingClientRect();
    expect(getComputedStyle(first!).borderTopWidth).toBe("0px");
    expect(getComputedStyle(last!).borderTopWidth).toBe("1px");
    expect(first!.getBoundingClientRect().top - summary.bottom).toBeCloseTo(8, 0);
    expect(panel.bottom - lastHeading.bottom).toBeCloseTo(9, 0);
    canvasElement.dataset.relationAnnotationListChecked = "passed";
  },
};

export const SavedRelationships: Story = {
  decorators: Narrow.decorators ?? [],
  render: () => (
    <details class="catalogue-relation relation-annotations">
      <summary>Mes liens annotés</summary>
      {[true, false].map((available) => (
        <RelationAnnotationRow
          edge={{
            id: available ? "0123456789abcdef" : "fedcba9876543210",
            kind: "credit:producer",
            provenance: "musicbrainz",
            from: { reference: "artist:camille", title: "Camille Laurent" },
            to: { reference: "recording:maree", title: "Marée haute" },
            began: null,
            ended: null,
            available,
            annotation: { note: null, tags: [available ? "Studio" : "Livret"] },
          }}
          vocabulary={[]}
        />
      ))}
    </details>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("Mes liens annotés"));
    expect(canvas.getByText("Studio")).toBeVisible();
    expect(canvas.getByText("Livret")).toBeVisible();
    expect(canvas.getByText(/Lien indisponible/)).toBeVisible();
    expect(canvas.getAllByRole("link", { name: "Marée haute" })).toHaveLength(1);
    expect(canvas.queryByRole("button", { name: "Modifier les étiquettes et notes" })).toBeNull();
    canvasElement.dataset.savedRelationshipsChecked = "passed";
  },
};

export const ContributionWidth: Story = {
  render: () => (
    <div class="relation-width-scenario">
      <style>{`.component-frame:has(.relation-width-scenario) { max-width: none; }`}</style>
      <RelationExplorerView
        entity={{
          ...root,
          items: [
            {
              reference: track.reference,
              title: track.title,
              reason: "track_contributions",
              detail: "Horizons",
              source: "tags",
              evidence: [],
            },
          ],
        }}
        trail={[]}
        mode="summary"
        onMode={() => {}}
        onSelect={() => {}}
        annotations={
          <details class="catalogue-relation relation-annotations">
            <summary>Notes et étiquettes des liens</summary>
            <p>Une annotation</p>
          </details>
        }
      />
    </div>
  ),
  play: ({ canvasElement }) => {
    const note = canvasElement.querySelector(".relation-annotations")!.getBoundingClientRect();
    const contribution = within(canvasElement)
      .getByRole("heading", { name: "Contributions aux pistes" })
      .closest("section")!
      .getBoundingClientRect();
    expect(Math.abs(note.left - contribution.left)).toBeLessThan(1);
    expect(Math.abs(note.right - contribution.right)).toBeLessThan(1);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.contributionWidthChecked = "passed";
  },
};
