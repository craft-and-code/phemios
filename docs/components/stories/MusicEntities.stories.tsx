import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { MusicEntityView } from "../../../src/components/MusicEntityView";

function Example() {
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
    </>
  );
}

const meta = { title: "Catalog/MusicEntities", component: Example } satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

export const MovementNavigation: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("link", { name: "I. Prélude" })).toHaveAttribute(
      "href",
      "#/work/work%3Aone",
    );
    const card = canvasElement.querySelector(".catalogue-relation")!;
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
    canvasElement.dataset.musicEntitiesChecked = "passed";
  },
};
export const Narrow: Story = {
  ...MovementNavigation,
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
          mbid: null,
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
