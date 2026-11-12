import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { ConcertResults } from "../../../src/components/ConcertResults";
import type { Concert } from "../../../src/concerts/directory";

const artist = "EnsembleFictifDesHorizonsEtDesOndes";
const event: Concert = {
  id: "fictional",
  title: "FestivalDesRivesEtDesHorizonsMusicaux",
  url: "https://example.org/concert",
  date: "2026-12-01",
  time: "20:30",
  timezone: "Europe/Paris",
  status: "scheduled",
  venue: "AuditoriumFictifDesMusiquesContemporaines",
  city: "Ville de démonstration",
  country: "France",
  countryCode: "FR",
  address: null,
  info: "Informations sur le concert de démonstration.",
  notice: null,
  price: null,
};

const meta = {
  title: "Sources/ConcertResults",
  component: ConcertResults,
  args: {
    rows: [
      {
        event,
        artist: { name: artist, references: ["artist:example"] },
        claim: { artist, at: Date.UTC(2026, 10, 12), events: [event], partial: false },
      },
    ],
  },
} satisfies Meta<typeof ConcertResults>;
export default meta;

export const Narrow: StoryObj<typeof meta> = {
  render: (args) => (
    <section class="concerts-page" style={{ "max-inline-size": "200px" }}>
      <ConcertResults {...args} />
    </section>
  ),
  play: async ({ canvasElement }) => {
    const list = canvasElement.querySelector<HTMLOListElement>(".concerts-list")!;
    const canvas = within(list);
    await userEvent.click(canvas.getByText("Informations", { exact: true }));
    expect(canvas.getByText(event.info!)).toBeVisible();
    const tickets = canvas.getByRole("link", { name: "Voir le concert et les billets" });
    expect(tickets.getBoundingClientRect().right).toBeLessThanOrEqual(
      list.getBoundingClientRect().right + 1,
    );
    expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth + 1);
    canvasElement.dataset.concertChecked = "passed";
  },
};
