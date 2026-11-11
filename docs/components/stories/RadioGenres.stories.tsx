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
    expect(within(group).queryByRole("button", { name: "Metal · 1" })).toBeNull();
    await userEvent.click(within(group).getByRole("button", { name: "Jazz · 2" }));
    expect(canvasElement.querySelectorAll(".radio-station-gallery > article")).toHaveLength(2);
    expect(c.queryByText("Example Rock")).toBeNull();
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

export const SingleStation: Story = {
  ...NoStyles,
  render: () => (
    <RadioGenreChips
      genres={radioGenres(stations.slice(0, 1))}
      total={1}
      selected={undefined}
      onSelect={() => {}}
    />
  ),
};

export const QueueAppend: Story = {
  render: () => {
    const [added, setAdded] = createSignal(0),
      [plays, setPlays] = createSignal(0),
      [inspected, setInspected] = createSignal("");
    return (
      <>
        <RadioStationGallery
          stations={stations.slice(0, 1)}
          onInspect={(station) => setInspected(station.name)}
          onPlay={() => {
            setPlays(plays() + 1);
          }}
          onAppend={async () => {
            setAdded(added() + 1);
            return 1;
          }}
          onFavourite={() => {}}
          writable
          loadLogo={() => stationLogoBytes()}
        />
        <output data-queued>{added()}</output>
        <output data-played>{plays()}</output>
        <output data-inspected>{inspected()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      cover = canvasElement.querySelector(".radio-cover") as HTMLElement;
    await userEvent.tab();
    const add = c.getByRole("button", { name: /Ajouter .* à la suite/ }),
      play = cover.querySelector("button.play-action") as HTMLButtonElement;
    const a = add.getBoundingClientRect(),
      b = play.getBoundingClientRect(),
      frame = cover.getBoundingClientRect();
    expect(Math.abs(a.right - b.right)).toBeLessThan(1);
    expect(a.top).toBeGreaterThan(b.bottom);
    expect(a.bottom).toBeLessThanOrEqual(frame.bottom);
    for (const button of [add, play]) {
      const r = button.getBoundingClientRect(),
        svg = button.querySelector("svg")!.getBoundingClientRect();
      expect(Math.abs(r.left + r.width / 2 - (svg.left + svg.width / 2))).toBeLessThan(1);
      expect(Math.abs(r.top + r.height / 2 - (svg.top + svg.height / 2))).toBeLessThan(1);
    }
    await userEvent.click(add);
    expect(canvasElement.querySelector("[data-queued]")).toHaveTextContent("1");
    expect(canvasElement.querySelector("[data-played]")).toHaveTextContent("0");
    await userEvent.click(c.getByRole("button", { name: /Voir la radio/ }));
    expect(canvasElement.querySelector("[data-played]")).toHaveTextContent("0");
    expect(canvasElement.querySelector("[data-inspected]")).toHaveTextContent(stations[0]!.name);
    await userEvent.click(play);
    expect(canvasElement.querySelector("[data-played]")).toHaveTextContent("1");
    canvasElement.dataset.radioQueueChecked = "passed";
  },
};
