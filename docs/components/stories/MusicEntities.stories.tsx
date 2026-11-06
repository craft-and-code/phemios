import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { MusicEntityView } from "../../../src/components/MusicEntityView";
import { CollectionCreateView } from "../../../src/components/CollectionCreateView";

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
    expect(relation.nextSibling?.textContent).toBe(" ");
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
