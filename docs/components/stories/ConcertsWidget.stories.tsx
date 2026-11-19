import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { ConcertColumns } from "../../../src/components/home-dashboard/ConcertColumns";
import type { Concert } from "../../../src/concerts/directory";
import "../../../src/components/HomeDashboardView.css";

const concert: Concert = {
  id: "fixture-concert",
  title: "Les nuits sonores",
  url: "https://tickets.example/concert",
  date: "2027-03-07",
  time: "19:00",
  timezone: null,
  status: null,
  venue: "Salle Horizon",
  city: "Ville Exemple",
  country: null,
  countryCode: null,
  address: null,
  info: null,
  notice: null,
  price: null,
};
const meta = {
  title: "Home/ConcertsWidget",
  component: ConcertColumns,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ConcertColumns>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Sources: Story = {
  args: { sources: [] },
  render: () => {
    const [both, setBoth] = createSignal(false);
    const jam = {
      provider: "JamBase" as const,
      events: () => [concert],
      loading: () => false,
      error: () => "",
      refresh: () => {},
    };
    const ticket = {
      ...jam,
      provider: "Ticketmaster" as const,
      events: () => [{ ...concert, title: "Lumières en scène" }],
    };
    return (
      <div style={{ padding: "12px" }}>
        <button onClick={() => setBoth(!both())}>Ticketmaster</button>
        <ConcertColumns sources={both() ? [jam, ticket] : [jam]} />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const grid = canvasElement.querySelector(".home-concert-columns")!;
    const jam = view.getByRole("region", { name: "JamBase" });
    expect(view.queryByRole("region", { name: "Ticketmaster" })).toBeNull();
    expect(jam.getBoundingClientRect().width).toBe(grid.getBoundingClientRect().width);
    await userEvent.click(view.getByRole("button", { name: "Ticketmaster" }));
    const ticket = view.getByRole("region", { name: "Ticketmaster" });
    expect(within(jam).getByRole("link", { name: "Les nuits sonores" })).toBeVisible();
    expect(within(jam).getByRole("link", { name: "Powered by JamBase" })).toBeVisible();
    expect(within(ticket).getByRole("link")).toHaveTextContent("Lumières en scène");
    const a = jam.getBoundingClientRect();
    const b = ticket.getBoundingClientRect();
    const bounds = grid.getBoundingClientRect();
    if (bounds.width >= 752) {
      expect(a.top).toBe(b.top);
      expect(a.right).toBeLessThan(b.left);
      expect(Math.abs(a.width - b.width)).toBeLessThan(2);
    } else {
      expect(a.bottom).toBeLessThan(b.top);
      expect(a.width).toBe(bounds.width);
      expect(b.width).toBe(bounds.width);
    }
    canvasElement.dataset.concertsWidgetChecked = "passed";
  },
};
