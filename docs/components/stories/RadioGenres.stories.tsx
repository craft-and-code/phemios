import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { batch, createMemo, createSignal, For } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { RadioGenreChips } from "../../../src/components/RadioGenreChips";
import { RadioStationDisplay } from "../../../src/components/RadioStationDisplay";
import { RadioStationGallery } from "../../../src/components/RadioStationGallery";
import { RadioWave } from "../../../src/components/RadioWave";
import { radioGenres, radiosInGenre } from "../../../src/radio/genres";
import { stationLogoBytes } from "../fixtures/station-logo";
const stations = [
  { uuid: "fictional-rock", name: "Example Rock", tags: "rock, metal, ROCK" },
  { uuid: "fictional-classical", name: "Example Classique", tags: "classique" },
  { uuid: "fictional-jazz", name: "Example Jazz", tags: "jazz" },
  { uuid: "fictional-mix", name: "Example Mix", tags: "rock, jazz, progressive & symphonic metal" },
].map((s) => ({ ...s, country: "France", countryCode: "FR", codec: "MP3", bitrate: 128 }));
const meta = { title: "Media/RadioGenres", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const InsideTuner: Story = {
  render: () => {
    const [genre, setGenre] = createSignal<string>(),
      [selected, setSelected] = createSignal(0),
      [plays, setPlays] = createSignal(0);
    const visible = createMemo(() => radiosInGenre(stations, genre()));
    return (
      <section class="page radio-page">
        <div class="radio-tuner">
          <RadioStationDisplay
            station={visible()[selected()]}
            position={selected() + 1}
            loadLogo={() => stationLogoBytes()}
          />
          <div class="radio-dial">
            <svg class="radio-scale" viewBox="0 0 900 120" aria-hidden="true">
              <RadioWave sample={() => false} />
              <For each={visible()}>
                {(_, i) => <line x1={20 + i() * 200} x2={20 + i() * 200} y1="40" y2="90" />}
              </For>
            </svg>
            <input
              class="radio-dial-input"
              type="range"
              min="0"
              max={visible().length - 1}
              value={selected()}
              aria-label="Station"
              onInput={(e) => setSelected(Number(e.currentTarget.value))}
            />
          </div>
          <RadioGenreChips
            genres={radioGenres(stations)}
            total={stations.length}
            selected={genre()}
            onSelect={(value) =>
              batch(() => {
                setGenre(value);
                setSelected(0);
              })
            }
          />
        </div>
        <RadioStationGallery
          stations={visible()}
          selected={visible()[selected()]?.uuid}
          loadLogo={() => stationLogoBytes()}
          onPlay={() => {
            setPlays((n) => n + 1);
          }}
        />
        <output data-testid="plays">{plays()}</output>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      group = c.getByRole("group", { name: "Genres des radios" });
    expect(within(group).getByRole("button", { name: "Tous · 4" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(group).queryByRole("button", { name: /Reggae/ })).toBeNull();
    await userEvent.click(within(group).getByRole("button", { name: "Metal · 1" }));
    expect(canvasElement.querySelectorAll(".radio-station-gallery > article")).toHaveLength(1);
    expect(c.queryByText("Example Jazz")).toBeNull();
    await userEvent.click(within(group).getByRole("button", { name: "Tous · 4" }));
    expect(canvasElement.querySelectorAll(".radio-station-gallery > article")).toHaveLength(4);
    await userEvent.click(within(group).getByRole("button", { name: "Rock · 2" }));
    expect(canvasElement.querySelectorAll(".radio-station-gallery > article")).toHaveLength(2);
    expect(c.getByTestId("plays")).toHaveTextContent("0");
    const tuner = canvasElement.querySelector(".radio-tuner")!.getBoundingClientRect(),
      dial = canvasElement.querySelector(".radio-dial")!.getBoundingClientRect(),
      chips = group.getBoundingClientRect();
    expect(chips.top).toBeGreaterThan(dial.bottom);
    expect(tuner.bottom - chips.bottom).toBeGreaterThanOrEqual(23);
    for (const button of group.querySelectorAll("button")) {
      const box = button.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(tuner.left + 23);
      expect(box.right).toBeLessThanOrEqual(tuner.right - 23);
    }
    canvasElement.dataset.radioGenresChecked = "passed";
  },
};

export const NoStyles: Story = {
  render: () => <RadioGenreChips genres={[]} total={1} selected={undefined} onSelect={() => {}} />,
  play: ({ canvasElement }) => {
    expect(canvasElement.querySelector(".radio-genre-filter")).toBeNull();
    canvasElement.dataset.radioGenresChecked = "passed";
  },
};
