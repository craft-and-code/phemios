import { createSignal } from "solid-js";
import type { Station } from "../../../src/radio/directory";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { RadioFavourites } from "../../../src/components/RadioFavourites";
import { CountryGlobe } from "../../../src/components/CountryGlobe";
import { artists, loadCountries } from "../fixtures/countries";
const stations = Array.from({ length: 30 }, (_, index) => ({
  uuid: `fictional-${index}`,
  name: `Example station ${index + 1}`,
  country: "France",
  countryCode: "FR",
  tags: "Rock",
  codec: "MP3",
  bitrate: 128,
}));
const meta = {
  title: "Media/RadioFavourites",
  component: RadioFavourites,
  args: {
    favourites: { stations: () => stations, error: () => "", toggle: async () => true },
    radio: {
      station: () => undefined,
      status: () => "idle",
      start: async () => {},
      stop: () => {},
    },
    writable: true,
  },
  render: (args) => (
    <section class="page radio-page radio-explorer">
      <aside class="radio-world" tabindex="0" aria-label="Country and favourite stations">
        <CountryGlobe
          artists={artists}
          loadCountries={loadCountries}
          selected={[]}
          onSelect={() => {}}
        />
        <RadioFavourites {...args} />
      </aside>
      <div class="radio-results">Fictional directory results</div>
    </section>
  ),
} satisfies Meta<typeof RadioFavourites>;
export default meta;
type Story = StoryObj<typeof meta>;
export const WholeColumnScroll: Story = {
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(within(canvasElement).getByRole("combobox", { name: "Pays" })).toBeVisible(),
    );
    const column = canvasElement.querySelector<HTMLElement>(".radio-world")!;
    const list = canvasElement.querySelector<HTMLElement>(".radio-favourites .radio-stations")!;
    expect(getComputedStyle(column).overflowY).toBe("auto");
    expect(parseFloat(getComputedStyle(column).paddingInlineEnd)).toBeGreaterThanOrEqual(8);
    expect(column.scrollHeight).toBeGreaterThan(column.clientHeight);
    expect(getComputedStyle(list).overflowY).toBe("visible");
    expect(list.scrollHeight).toBeLessThanOrEqual(list.clientHeight + 1);
  },
};

export const InspectActions: Story = {
  args: {
    favourites: { stations: () => stations.slice(0, 2), error: () => "", toggle: async () => true },
    onInspect: () => {},
  },
  render: (args) => {
    const [station, setStation] = createSignal<Station>();
    return (
      <RadioFavourites
        {...args}
        radio={{
          station,
          status: () => (station() ? "playing" : "idle"),
          start: async (value) => {
            setStation(value);
          },
          stop: () => setStation(undefined),
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const favourite = c.getByRole("button", {
      name: "Retirer Example station 1 des radios favorites",
    });
    const playButton = c.getByRole("button", { name: "Écouter Example station 1" });
    const heart = favourite.getBoundingClientRect();
    const play = playButton.getBoundingClientRect();
    expect(getComputedStyle(favourite).borderColor).toBe(getComputedStyle(playButton).borderColor);
    expect(getComputedStyle(favourite.querySelector("svg")!).fill).toBe("rgb(216, 243, 106)");
    expect(play.left - heart.right).toBe(4);
    expect(play.width).toBe(heart.width);
    expect(play.height).toBe(heart.height);
    expect(Math.abs((heart.top + heart.bottom) / 2 - (play.top + play.bottom) / 2)).toBeLessThan(1);
    await userEvent.click(c.getByRole("button", { name: "Écouter Example station 1" }));
    const stop = c.getByRole("button", { name: "Arrêter la radio" });
    expect(stop).toBeEnabled();
    expect(c.getByRole("button", { name: "Écouter Example station 2" })).toBeEnabled();
    expect(stop.querySelector("svg")).toHaveClass("lucide-square");
    expect(stop.getBoundingClientRect().right).toBeCloseTo(play.right);
    await userEvent.click(stop);
    expect(c.getByRole("button", { name: "Écouter Example station 1" })).toBeEnabled();
    canvasElement.dataset.radioFavouriteActionsChecked = "passed";
  },
};
