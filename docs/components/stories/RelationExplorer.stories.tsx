import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { RelationExplorerView } from "../../../src/components/RelationExplorerView";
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
function Example() {
  const [mode, setMode] = createSignal<"summary" | "map">("summary");
  const [focus, setFocus] = createSignal(root);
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
    await userEvent.click(canvas.getByText("Relations et sources"));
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
    expect(buttonBounds.height).toBeGreaterThanOrEqual(44);
    expect(
      Math.abs(buttonBounds.y + buttonBounds.height / 2 - (fieldBounds.y + fieldBounds.height / 2)),
    ).toBeLessThan(2);
    await userEvent.type(field, "Alex");
    field.select();
    expect(field.selectionStart).toBe(0);
    expect(field.selectionEnd).toBe("Alex".length);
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
