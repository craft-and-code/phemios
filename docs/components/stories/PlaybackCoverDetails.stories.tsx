import "../../../src/components/PresentationDialog.css";
import { WaveformSeekView } from "../../../src/components/WaveformSeekView";
import { createSeekVisualState } from "../../../src/library/seek-progress";
import { idlePlayback, type PlaybackState } from "../../../src/library/playback-state";
import { PlaybackVisualControls } from "../../../src/components/PlaybackVisualControls";
import { createSignal, onMount, onCleanup, Show } from "solid-js";
import { PlaybackViewActions } from "../../../src/components/PlaybackViewActions";
import { createJSXDecorator, type Meta, type StoryObj } from "storybook-solidjs-vite";
import { expect, fireEvent, waitFor, userEvent, within } from "storybook/test";
import { PlaybackCoverDetails } from "../../../src/components/PlaybackCoverDetails";
import { PlaybackTrackHeader } from "../../../src/components/PlaybackTrackHeader";
import { AlbumFormatBadges } from "../../../src/components/AlbumFormatBadges";
import { TrackAuthenticityBadges } from "../../../src/components/TrackAuthenticityBadges";
import { PlaybackMeterSettings } from "../../../src/components/PlaybackMeterSettings";
import { createPlaybackMeterPreference } from "../../../src/library/playback-meter-preference";
import "../../../src/styles/settings.css";
import { TelevisionDocument } from "../../../src/presentation/TelevisionDocument";
const meta = {
  title: "Media/PlaybackCoverDetails",
  component: PlaybackCoverDetails,
  args: {
    reference: "track:fictional",
    artistReference: "artist:@phemios/local/horizon",
    albumReference: "release:@phemios/local/chemins",
    title: "Une lumière dans la nuit",
    artist: "Ensemble Horizon",
    album: "Les chemins du ciel",
    artwork: (
      <div
        class="artwork"
        style={{
          background: "linear-gradient(140deg,#233c52,#685f82 55%,#c3d0a2)",
          display: "grid",
          "place-items": "center",
          color: "white",
          "font-size": "32px",
        }}
      >
        HORIZON
      </div>
    ),
    facts: [
      {
        label: "Année",
        value: (
          <a class="metadata-link" href="#/albums">
            2024
          </a>
        ),
      },
      {
        label: "Labels",
        value: (
          <a class="metadata-link" href="#/label/label%3Afictional">
            Horizon Records
          </a>
        ),
      },
      { label: "Format source", value: "FLAC" },
      { label: "Fréquence source", value: "96000 Hz" },
      { label: "Précision source", value: "24 bits" },
      { label: "Fréquence de sortie", value: "48000 Hz" },
      { label: "Sortie", value: "Interface de test" },
      { label: "Mode de lecture", value: "DSP" },
    ],
    credits: [
      {
        reference: "artist:fictional",
        name: "Interprète de démonstration",
        role: "Piano",
        source: "tags",
      },
    ],
    levels: [0.25, 0.7, 0.12, 0.45],
    mono: false,
    metersAvailable: true,
    playing: true,
  },
  parameters: {
    docs: {
      description: {
        component:
          "Production layout with fictional source facts and callback levels; no audio or physical device is simulated.",
      },
    },
  },
} satisfies Meta<typeof PlaybackCoverDetails>;
export default meta;
type Story = StoryObj<typeof meta>;
const nextTrackTitle = "La persistance d’un souvenir au bord de la mer";

export const SourceBadgesAndGenre: Story = {
  render: (args) => {
    const [details, setDetails] = createSignal(false);
    const [track, setTrack] = createSignal<"initial" | "loading" | "ready">("initial");
    const badges = () => (
      <AlbumFormatBadges
        formats={[{ codec: "flac", container: "flac", sample_rate: 96000, bit_depth: 24 }]}
      >
        <TrackAuthenticityBadges
          analyses={[
            {
              source: "flaccompagnon",
              stale: false,
              source_data: {
                analyses_run: ["authenticity"],
                detections: { summary: "Clean" },
              },
            },
          ]}
        />
      </AlbumFormatBadges>
    );
    const headerBadges = () => {
      if (track() === "initial") return badges();
      if (track() === "ready")
        return (
          <AlbumFormatBadges
            formats={[{ codec: "flac", container: "flac", sample_rate: 44100, bit_depth: 16 }]}
          />
        );
    };
    return (
      <>
        <button type="button" onClick={() => setDetails(true)}>
          Pochette et détails
        </button>
        <button type="button" onClick={() => setTrack("loading")}>
          Piste suivante
        </button>
        <button type="button" onClick={() => setTrack("ready")}>
          Afficher les badges
        </button>
        <Show
          when={details()}
          fallback={
            <div class="playback-main">
              <div class="playback-stage">
                <PlaybackTrackHeader
                  title={track() === "initial" ? args.title : nextTrackTitle}
                  titleHref="#/track/fixture"
                  artist={track() === "initial" ? args.artist : "Rivages"}
                  artistReference="artist:fixture"
                  cover={<span class="artwork" aria-hidden="true" />}
                  badges={headerBadges()}
                />
              </div>
            </div>
          }
        >
          <PlaybackCoverDetails {...args} genre="Post-rock · Ambient" badges={badges()} />
        </Show>
      </>
    );
  },
  play: async ({ canvasElement, args }) => {
    await document.fonts.ready;
    const c = within(canvasElement);
    const header = c.getByRole("banner");
    const artist = within(header).getByRole("link", { name: args.artist }).getBoundingClientRect();
    const badges = within(header).getByText("FLAC").parentElement!;
    const badgeRow = badges.getBoundingClientRect();
    expect(badgeRow.top).toBeGreaterThan(artist.bottom);
    expect(badgeRow.left).toBeCloseTo(artist.left, 0);
    expect(badgeRow.right).toBeLessThanOrEqual(header.getBoundingClientRect().right);
    for (const label of ["FLAC", "Hi-Res", "Clean"]) {
      expect(within(badges).getByText(label)).toBeVisible();
    }
    const headerPositions = () =>
      [".artwork", "h1", "p"].map((selector) => {
        const { x, y } = header.querySelector(selector)!.getBoundingClientRect();
        return [x, y];
      });
    const initialPositions = headerPositions();
    const initialBottom = header.getBoundingClientRect().bottom;
    await userEvent.click(c.getByRole("button", { name: "Piste suivante" }));
    const nextTitle = within(header).getByRole("link", { name: nextTrackTitle });
    expect(within(header).queryByText("Clean")).not.toBeInTheDocument();
    expect(headerPositions()).toEqual(initialPositions);
    expect(header.getBoundingClientRect().bottom).toBe(initialBottom);
    expect(nextTitle).toHaveAttribute("title", nextTrackTitle);
    await userEvent.click(c.getByRole("button", { name: "Afficher les badges" }));
    const cd = within(header).getByText("Qualité CD");
    expect(cd.getBoundingClientRect().top).toBeCloseTo(badgeRow.top, 0);
    expect(headerPositions()).toEqual(initialPositions);
    expect(header.getBoundingClientRect().bottom).toBe(initialBottom);
    await userEvent.click(c.getByRole("button", { name: "Pochette et détails" }));
    const info = canvasElement.querySelector<HTMLElement>(".playback-cover-information")!;
    const genre = within(info).getByText("Post-rock · Ambient").getBoundingClientRect();
    const share = within(info).getByRole("button", { name: "Partager" }).getBoundingClientRect();
    const group = info.querySelector<HTMLElement>(".album-format-badges")!;
    expect(genre.bottom).toBeLessThan(group.getBoundingClientRect().top);
    expect(group.getBoundingClientRect().bottom).toBeLessThanOrEqual(share.top);
    expect(within(group).getByText("Clean")).toBeVisible();
    expect(info.scrollWidth).toBeLessThanOrEqual(info.clientWidth + 1);
    canvasElement.dataset.playbackSourceBadgesChecked = "passed";
  },
};

export const Stereo: Story = {
  play: async ({ canvasElement, args }) => {
    await document.fonts.ready;
    const host = canvasElement.querySelector(".playback-cover-host")!;
    const info = canvasElement.querySelector(".playback-cover-information")!;
    const cover = canvasElement.querySelector(".playback-cover-perspective")!;
    expect(cover.getBoundingClientRect().width).toBeGreaterThan(200);
    // The animated artwork can extend into the host padding without creating a scrollbar.
    expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth + 1);
    expect(info.scrollWidth).toBeLessThanOrEqual(info.clientWidth + 1);
    expect(canvasElement.querySelectorAll('[role="meter"]').length).toBe(args.mono ? 1 : 2);
    expect(within(canvasElement).getByRole("link", { name: "Horizon Records" })).toHaveAttribute(
      "href",
      "#/label/label%3Afictional",
    );
    const c = within(canvasElement);
    expect(getComputedStyle(c.getByText("EN ÉCOUTE")).color).toBe(
      getComputedStyle(c.getByText("Crédits locaux")).color,
    );
    expect(c.getByRole("link", { name: args.title })).toHaveAttribute(
      "href",
      "#/track/track%3Afictional",
    );
    expect(c.getByRole("link", { name: args.artist })).toHaveAttribute(
      "href",
      "#/artist/artist%3A%40phemios%2Flocal%2Fhorizon",
    );
    expect(c.getByRole("link", { name: args.album })).toHaveAttribute(
      "href",
      "#/album/release%3A%40phemios%2Flocal%2Fchemins",
    );
    const image = canvasElement.querySelector(".playback-large-cover")!.getBoundingClientRect();
    expect(Math.abs(image.width - image.height)).toBeLessThan(2);
    canvasElement.dataset.detailsChecked = "passed";
  },
};
export const Mono: Story = { ...Stereo, args: { mono: true, levels: [0.3, 0.75, 0.3, 0.75] } };
export const OriginalOutput: Story = {
  args: {
    metersAvailable: false,
    facts: [{ label: "Mode de lecture", value: "PCM entier" }],
  },
};
export const Narrow: Story = {
  ...Stereo,
  render: (args) => (
    <div style={{ width: "400px", "max-width": "100%" }}>
      <PlaybackCoverDetails {...args} />
    </div>
  ),
};

export const PlaybackHost: Story = {
  render: (args) => {
    const [scene, setScene] =
      createSignal<import("../../../src/visualizer/layers").PlaybackPresentation>("cover");
    return (
      <section
        class="playback-page"
        data-playback-host-check
        style={{ height: "680px", "max-width": "100%" }}
      >
        <style>{`.component-frame:has([data-playback-host-check]) { max-width: none; }`}</style>
        <div class="playback-main">
          <PlaybackViewActions
            expanded={false}
            queue={false}
            onExpand={() => {}}
            onQueue={() => {}}
          />
          <div class="playback-stage">
            <PlaybackVisualControls
              scene={scene()}
              lyricsVisible={false}
              synced={false}
              spectrum={false}
              barStyle="gradient"
              bandsAvailable
              onScene={setScene}
              onLyrics={() => {}}
              onBands={() => {}}
            />
            <Show
              when={scene() === "cover"}
              fallback={
                <>
                  <header class="playback-view-header">
                    <h1>Ordinary presentation</h1>
                  </header>
                  <div class="playback-visuals" />
                </>
              }
            >
              <PlaybackCoverDetails {...args} />
            </Show>
          </div>
        </div>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const toolbar = canvasElement.querySelector(".playback-view-actions")!.getBoundingClientRect();
    const cover = canvasElement
      .querySelector(".playback-cover-perspective")!
      .getBoundingClientRect();
    expect(toolbar.bottom).toBeLessThanOrEqual(cover.top);
    const buttons = [...canvasElement.querySelectorAll(".scene-controls button")].map((button) =>
      button.getBoundingClientRect(),
    );
    for (let i = 1; i < buttons.length; i++) {
      expect(buttons[i]!.left).toBe(buttons[0]!.left);
      expect(buttons[i]!.top).toBeGreaterThan(buttons[i - 1]!.bottom);
    }
    expect(
      canvasElement.querySelector(
        '.playback-view-actions [aria-label="Pochette et détails de lecture"]',
      ),
    ).toBeNull();
    const host = canvasElement.querySelector(".playback-cover-host")!;
    expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth + 1);
    const stage = canvasElement.querySelector(".playback-stage")!.getBoundingClientRect();
    const page = canvasElement.querySelector(".playback-page")!.getBoundingClientRect();
    expect(host.getBoundingClientRect().bottom).toBeLessThanOrEqual(stage.bottom + 1);
    expect(stage.bottom).toBeLessThanOrEqual(page.bottom);
    const c = within(canvasElement);
    expect(getComputedStyle(c.getByText("EN ÉCOUTE")).color).toBe(
      getComputedStyle(c.getByText("Crédits locaux")).color,
    );
    const controls = canvasElement.querySelector(".scene-controls")!;
    const before = controls.getBoundingClientRect();
    await userEvent.click(c.getByRole("button", { name: /^Sphère$/ }));
    expect(canvasElement.querySelector(".playback-cover-host")).toBeNull();
    expect(c.getByRole("button", { name: /^Sphère$/ })).toHaveAttribute("aria-pressed", "true");
    expect(controls.getBoundingClientRect().top).toBe(before.top);
    expect(controls.getBoundingClientRect().left).toBe(before.left);
    await userEvent.click(c.getByRole("button", { name: "Pochette et détails de lecture" }));
    expect(canvasElement.querySelector(".playback-visuals")).toBeNull();
    expect(controls.getBoundingClientRect().top).toBe(before.top);
    expect(controls.getBoundingClientRect().left).toBe(before.left);
    canvasElement.dataset.hostChecked = "passed";
  },
};

export const ContinuousTelemetry: Story = {
  render: (args) => {
    const [tick, setTick] = createSignal(0);
    onMount(() => {
      const timer = setInterval(() => setTick((n) => n + 1), 16);
      onCleanup(() => clearInterval(timer));
    });
    return (
      <PlaybackCoverDetails
        {...args}
        reference={(tick(), args.reference)}
        clipping={tick() % 2 === 0}
        facts={(tick(), args.facts.map((row) => ({ ...row })))}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const cover = canvasElement.querySelector<HTMLElement>(".playback-cover-perspective")!;
    const image = cover.querySelector<HTMLElement>(".playback-large-cover")!;
    const fact = canvasElement.querySelector(".playback-signal-facts dd")!;
    const rect = fact.getBoundingClientRect();
    const initialTransform = image.style.transform;
    fireEvent.pointerMove(document.body, {
      pointerType: "mouse",
      clientX: window.innerWidth * 0.2,
      clientY: window.innerHeight * 0.2,
    });
    await waitFor(() => expect(image.style.transform).not.toBe(initialTransform));
    const transform = image.style.transform;
    await new Promise((resolve) => setTimeout(resolve, 160));
    expect(image.style.transform).toBe(transform);
    expect(fact.isConnected).toBe(true);
    const after = fact.getBoundingClientRect();
    expect(after.x).toBe(rect.x);
    expect(after.y).toBe(rect.y);
    expect(
      canvasElement.querySelector('[aria-label="Activer les mouvements de l’appareil"]'),
    ).toBeNull();
    canvasElement.dataset.telemetryChecked = "passed";
  },
};

export const WideCredits: Story = {
  render: (args) => (
    <div data-wide-credit-check>
      <style>{`.component-frame:has([data-wide-credit-check]) { max-width: none; }`}</style>
      <PlaybackCoverDetails {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const info = canvasElement
      .querySelector(".playback-cover-information")!
      .getBoundingClientRect();
    const frequency = canvasElement
      .querySelector(".playback-signal-facts > div:nth-child(2) dd")!
      .getBoundingClientRect();
    const role = canvasElement
      .querySelector(".track-credit-list li .track-credit-role")!
      .getBoundingClientRect();
    expect(Math.abs(frequency.left - role.left)).toBeLessThan(1);
    expect(info.width).toBeLessThanOrEqual(672);
    canvasElement.dataset.creditsChecked = "passed";
  },
};

export const NarrowHost: Story = {
  ...PlaybackHost,
  decorators: [
    createJSXDecorator((Story) => (
      <div style={{ width: "600px", "max-width": "100%" }}>
        <Story />
      </div>
    )),
  ],
};

export const SidebarWidth: Story = {
  ...PlaybackHost,
  decorators: [
    createJSXDecorator((Story) => (
      <div style={{ width: "200px", "max-width": "100%" }}>
        <Story />
      </div>
    )),
  ],
  play: async (context) => {
    await PlaybackHost.play!(context);
    const canvas = within(context.canvasElement);
    for (const meter of canvas.getAllByRole("meter"))
      expect(meter.getBoundingClientRect().width).toBeGreaterThanOrEqual(24);
    context.canvasElement.dataset.sidebarCoverChecked = "passed";
  },
};

export const AudioReactiveMotion: Story = {
  render: (args) => {
    const [rms, setRms] = createSignal(0),
      [playing, setPlaying] = createSignal(true);
    return (
      <>
        <PlaybackCoverDetails {...args} levels={[rms(), 1, rms(), 1]} playing={playing()} />
        <div class="component-controls">
          <button
            onClick={() => {
              setPlaying(true);
              setRms(0);
            }}
          >
            Silence
          </button>
          <button
            onClick={() => {
              setPlaying(true);
              setRms(1);
            }}
          >
            Signal fort
          </button>
          <button onClick={() => setPlaying(false)}>Pause</button>
        </div>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const pulse = canvasElement.querySelector<HTMLElement>(".playback-cover-pulse")!;
    const scale = () => Number(/scale\(([^)]+)\)/.exec(pulse.style.transform)?.[1]);
    const fact = canvasElement.querySelector(".playback-signal-facts")!;
    const host = canvasElement.querySelector(".playback-cover-host")!;
    const relative = () => ({
      x: fact.getBoundingClientRect().x - host.getBoundingClientRect().x,
      y: fact.getBoundingClientRect().y - host.getBoundingClientRect().y,
    });
    const before = relative();
    expect(scale()).toBe(1);
    await userEvent.click(c.getByRole("button", { name: "Signal fort" }));
    expect(scale()).toBe(1.06);
    expect(relative().x).toBe(before.x);
    expect(relative().y).toBe(before.y);
    await userEvent.click(c.getByRole("button", { name: /^Pause$/ }));
    expect(scale()).toBe(1);
    await userEvent.click(c.getByRole("button", { name: "Silence" }));
    expect(scale()).toBe(1);
    canvasElement.dataset.audioMotionChecked = "passed";
  },
};

/** Match the real bounded main, including leaving the fixed fullscreen grid. */
export const FullscreenRoundTrip: Story = {
  render: (args) => {
    const [expanded, setExpanded] = createSignal(false);
    return (
      <main data-cover-roundtrip style={{ height: "620px", width: "100%", overflow: "hidden" }}>
        <style>{`.component-frame:has([data-cover-roundtrip]) { max-width: none; }`}</style>
        <section class="playback-page" classList={{ "is-immersive": expanded() }}>
          <div class="playback-main">
            <PlaybackViewActions
              expanded={expanded()}
              queue={false}
              onExpand={() => setExpanded(!expanded())}
              onQueue={() => {}}
            />
            <div class="playback-stage">
              <PlaybackCoverDetails {...args} />
            </div>
          </div>
        </section>
      </main>
    );
  },
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const c = within(canvasElement);
    const size = () =>
      canvasElement.querySelector(".playback-cover-perspective")!.getBoundingClientRect();
    const before = size();
    const host = canvasElement.querySelector(".playback-cover-host")!;
    const meters = canvasElement.querySelector(".channel-meters")!;
    expect(meters.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      host.getBoundingClientRect().bottom,
    );
    for (let i = 0; i < 2; i++) {
      await userEvent.click(
        c.getByRole("button", { name: "Afficher la vue Lecture en plein écran" }),
      );
      await userEvent.click(
        c.getByRole("button", { name: "Quitter le plein écran de la vue Lecture" }),
      );
      await waitFor(() => expect(Math.abs(size().width - before.width)).toBeLessThan(1));
      expect(meters.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        host.getBoundingClientRect().bottom,
      );
    }
    const cover = canvasElement.querySelector<HTMLElement>(".playback-large-cover")!;
    fireEvent.pointerMove(window, {
      pointerType: "mouse",
      clientX: window.innerWidth / 2,
      clientY: window.innerHeight / 2,
    });
    await new Promise(requestAnimationFrame);
    const oldTransform = getComputedStyle(cover).transform;
    fireEvent.pointerMove(window, { pointerType: "mouse", clientX: 0, clientY: 0 });
    await new Promise(requestAnimationFrame);
    expect(getComputedStyle(cover).transitionDuration).toBe("0s");
    expect(getComputedStyle(cover).transform).not.toBe(oldTransform);
    canvasElement.dataset.roundtripChecked = "passed";
  },
};

export const NarrowFullscreenRoundTrip: Story = {
  ...FullscreenRoundTrip,
  decorators: [
    (Story) => (
      <div style={{ width: "600px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const ProgrammeMeters: Story = {
  render: (args) => {
    let saved: string | null = null;
    const preference = createPlaybackMeterPreference({
      getItem: () => saved,
      setItem: (_key, value) => {
        saved = value;
      },
    });
    const [admitted, setAdmitted] = createSignal(true);
    const [rightDbfs, setRightDbfs] = createSignal(-4);
    return (
      <div>
        <PlaybackMeterSettings
          mode={preference.mode()}
          error={preference.error()}
          onChange={preference.choose}
        />
        <button onClick={() => setAdmitted(!admitted())}>Simuler une sortie sans PPM</button>
        <button onClick={() => setRightDbfs(-2)}>Augmenter le signal test</button>
        <PlaybackCoverDetails
          {...args}
          meterMode={preference.mode()}
          ppmLevels={admitted() ? [10 ** (-18 / 20), 10 ** (rightDbfs() / 20)] : undefined}
        />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const select = view.getByRole("combobox", { name: "Indicateur sous la pochette" });
    expect(select).toHaveValue("rms-peak");
    expect(view.getByRole("meter", { name: "Niveau gauche" })).toHaveAttribute(
      "aria-valuemin",
      "-60",
    );
    const red = "rgb(255, 59, 48)";
    const rmsFill = view.getByRole("meter", { name: "Niveau droit" }).querySelector("i")!;
    expect(getComputedStyle(rmsFill).backgroundImage).toContain(red);
    await userEvent.selectOptions(select, "ppm-iia");
    const left = view.getByRole("meter", { name: "Niveau gauche" });
    expect(left).toHaveAttribute("aria-valuetext", "4.0 PPM");
    const one = view.getByText("1", { exact: true }).getBoundingClientRect();
    expect(Math.abs(one.left + one.width / 2 - left.getBoundingClientRect().left)).toBeLessThan(2);
    const filled = left.querySelector("i")!;
    const right = view.getByRole("meter", { name: "Niveau droit" });
    expect(right).toHaveAttribute("aria-valuetext", "Au-delà de 7 PPM · −4.0 dBFS");
    const rightFill = right.querySelector("i")!;
    const before = rightFill.style.clipPath;
    expect(before).not.toBe("inset(0px)");
    expect(getComputedStyle(rightFill).backgroundImage).toContain(red);
    expect(getComputedStyle(canvasElement.querySelector("[data-permitted]")!).color).toBe(red);
    await userEvent.click(view.getByRole("button", { name: "Augmenter le signal test" }));
    expect(right).toHaveAttribute("aria-valuetext", "Au-delà de 7 PPM · −2.0 dBFS");
    expect(rightFill.style.clipPath).not.toBe(before);
    const changed = rightFill.style.clipPath;
    await userEvent.selectOptions(select, "ppm-iib");
    expect(left).toHaveAttribute("aria-valuetext", "0.0 dBr");
    expect(filled.style.clipPath).toContain("60%");
    expect(right).toHaveAttribute("aria-valuetext", "+16.0 dBr");
    expect(right).toHaveAttribute("data-overload", "true");
    expect(rightFill.style.clipPath).toBe(changed);
    expect(getComputedStyle(rightFill).backgroundImage).toContain(red);
    expect(getComputedStyle(canvasElement.querySelector("[data-permitted]")!).color).toBe(red);
    const scale = canvasElement.querySelector<HTMLElement>(".programme-meter-scale")!;
    const midpoint = within(scale).getByText("Test").getBoundingClientRect();
    const track = left.getBoundingClientRect();
    expect(
      Math.abs(midpoint.x + midpoint.width / 2 - track.x - track.width * 0.4),
    ).toBeLessThanOrEqual(2);
    expect(scale.scrollWidth).toBeLessThanOrEqual(scale.clientWidth + 1);
    const lastTick = within(scale).getByText("+12").getBoundingClientRect();
    expect(lastTick.height).toBeLessThanOrEqual(midpoint.height);
    const fullScale = within(scale).getByText("0 dBFS").getBoundingClientRect();
    expect(fullScale.top).toBeGreaterThan(lastTick.top);
    expect(fullScale.top + 1).toBeGreaterThanOrEqual(lastTick.bottom);
    expect(fullScale.right).toBeLessThanOrEqual(scale.getBoundingClientRect().right + 1);
    await userEvent.click(view.getByRole("button", { name: "Simuler une sortie sans PPM" }));
    expect(view.queryByRole("meter")).toBeNull();
    expect(view.getByText("Mesure de niveau indisponible pour cette sortie.")).toBeVisible();
    await userEvent.selectOptions(select, "rms-peak");
    expect(view.getByRole("meter", { name: "Niveau gauche" })).toHaveAttribute(
      "aria-valuemin",
      "-60",
    );
    await userEvent.click(view.getByRole("button", { name: "Simuler une sortie sans PPM" }));
    await userEvent.selectOptions(select, "ppm-iib");
    canvasElement.dataset.programmeMetersChecked = "passed";
  },
};

export const WaveformSeek: Story = {
  render: (args) => {
    const playing: PlaybackState = {
      ...idlePlayback,
      status: "playing",
      reference: args.reference,
      duration_ms: 10000,
      levels: args.levels,
      ppm_levels: [0.2, 0.4],
    };
    const [state, setState] = createSignal(playing);
    const [pending, setPending] = createSignal(false);
    const visual = createSeekVisualState(state, pending);
    return (
      <>
        <PlaybackCoverDetails
          {...args}
          meterMode="ppm-iia"
          levels={visual().levels}
          ppmLevels={visual().ppm_levels}
          playing={visual().status === "playing"}
        />
        <WaveformSeekView
          state={state()}
          duration={10000}
          position={state().position_ms}
          busy={false}
          loading={false}
          error=""
          title={undefined}
          path="M0 20L1000 20"
          complete
          onPreview={() => {}}
          onClearPreview={() => {}}
          onSeek={(position) => {
            setPending(true);
            setState({
              ...idlePlayback,
              reference: playing.reference,
              status: "connecting",
              position_ms: position,
            });
          }}
        />
        <button
          onClick={() => {
            setState({ ...playing, position_ms: state().position_ms, ppm_levels: [0.5, 0.3] });
            setPending(false);
          }}
        >
          Confirmer le déplacement
        </button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const cover = canvasElement.querySelector(".playback-cover-pulse")!;
    const art = cover.firstElementChild;
    const scale = (cover as HTMLElement).style.transform;
    const meter = view.getByRole("meter", { name: "Niveau gauche" });
    const height = meter.parentElement!.parentElement!.getBoundingClientRect().height;
    const before = meter.getAttribute("aria-valuenow");
    await fireEvent.change(view.getByRole("slider"), { target: { value: "6000" } });
    expect(view.getByRole("slider")).toBeDisabled();
    expect(view.getByRole("meter", { name: "Niveau gauche" })).toBe(meter);
    expect(meter.parentElement!.parentElement!.getBoundingClientRect().height).toBe(height);
    expect(canvasElement.querySelector(".playback-cover-pulse")!.firstElementChild).toBe(art);
    expect((cover as HTMLElement).style.transform).toBe(scale);
    await userEvent.click(view.getByRole("button", { name: "Confirmer le déplacement" }));
    expect(view.getByRole("meter", { name: "Niveau gauche" })).toBe(meter);
    expect(meter.getAttribute("aria-valuenow")).not.toBe(before);
    canvasElement.dataset.seekChecked = "passed";
  },
};

export const TelevisionInset: Story = {
  render: (args) => (
    <section class="playback-page is-immersive is-television">
      <div class="playback-main">
        <div class="playback-stage">
          <PlaybackCoverDetails {...args} playing={false} />
        </div>
      </div>
    </section>
  ),
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const frame = canvasElement.querySelector(".playback-main")!.getBoundingClientRect();
    const cover = canvasElement
      .querySelector(".playback-cover-perspective")!
      .getBoundingClientRect();
    expect(cover.width).toBeGreaterThan(100);
    expect(cover.left - frame.left).toBeGreaterThan(20);
    expect(Math.abs(cover.left - frame.left - (cover.top - frame.top))).toBeLessThan(1);
    expect(cover.bottom).toBeLessThan(frame.bottom);
    canvasElement.dataset.televisionInsetChecked = "passed";
  },
};

export const TelevisionScroll: Story = {
  render: (args) => {
    const [target, setTarget] = createSignal<Window>();
    const [scroll, setScroll] = createSignal({ reference: args.reference, progress: 0 });
    const facts = Array.from({ length: 36 }, (_, n) => ({
      label: `Fact ${n}`,
      value: `Detail ${n}`,
    }));
    let mac!: HTMLDivElement;
    return (
      <>
        <button
          onClick={() => {
            const host = mac.querySelector<HTMLElement>(".playback-cover-host")!;
            host.scrollTop = (host.scrollHeight - host.clientHeight) * 0.6;
            host.dispatchEvent(new Event("scroll"));
          }}
        >
          Scroll Mac details
        </button>
        <div
          ref={(node) => {
            mac = node;
          }}
          class="playback-stage"
          style={{ height: "320px", display: "flex", overflow: "hidden" }}
        >
          <PlaybackCoverDetails
            {...args}
            facts={facts}
            scroll={{ value: scroll(), publish: setScroll }}
          />
        </div>
        <iframe
          title="TV cover details"
          srcdoc="<!doctype html><html><head></head><body></body></html>"
          style={{ width: "100%", height: "300px", border: "0" }}
          onLoad={(e) => setTarget(e.currentTarget.contentWindow!)}
        />
        <Show when={target()}>
          {(view) => (
            <TelevisionDocument target={view()} onReady={() => {}}>
              <div
                class="playback-stage"
                style={{ height: "280px", display: "flex", overflow: "hidden" }}
              >
                <PlaybackCoverDetails {...args} facts={facts} scroll={{ value: scroll() }} />
              </div>
            </TelevisionDocument>
          )}
        </Show>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() =>
      expect(
        canvasElement
          .querySelector("iframe")!
          .contentDocument!.querySelector(".playback-cover-host"),
      ).not.toBeNull(),
    );
    const mac = canvasElement.querySelector<HTMLElement>(".playback-cover-host")!;
    const tv = canvasElement
      .querySelector("iframe")!
      .contentDocument!.querySelector<HTMLElement>(".playback-cover-host")!;
    await userEvent.click(c.getByRole("button", { name: "Scroll Mac details" }));
    expect(mac.scrollTop).toBeGreaterThan(0);
    await waitFor(() =>
      expect(Math.abs(tv.scrollTop / (tv.scrollHeight - tv.clientHeight) - 0.6)).toBeLessThan(0.02),
    );
    canvasElement.dataset.tvScrollChecked = "passed";
  },
};

export const TelevisionProgrammeMeters: Story = {
  render: (args) => {
    const [target, setTarget] = createSignal<Window>();
    const [high, setHigh] = createSignal(false);
    const [mode, setMode] = createSignal<"ppm-iia" | "ppm-iib">("ppm-iia");
    return (
      <>
        <button onClick={() => setHigh(!high())}>Changer le niveau TV</button>
        <button onClick={() => setMode("ppm-iib")}>Passer en PPM IIb</button>
        <iframe
          title="PPM sur la TV"
          srcdoc="<!doctype html><html><head></head><body></body></html>"
          style={{ width: "100%", height: "560px", border: "0" }}
          onLoad={(e) => setTarget(e.currentTarget.contentWindow!)}
        />
        <Show when={target()}>
          {(view) => (
            <TelevisionDocument target={view()} onReady={() => {}}>
              <section class="playback-page is-immersive is-television">
                <div class="playback-main">
                  <div class="playback-stage">
                    <PlaybackCoverDetails
                      {...args}
                      meterMode={mode()}
                      ppmLevels={[10 ** ((high() ? -6 : -18) / 20), 0.12]}
                    />
                  </div>
                </div>
              </section>
            </TelevisionDocument>
          )}
        </Show>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const tv = canvasElement.querySelector("iframe")!.contentWindow!;
    await waitFor(() => expect(tv.document.querySelector(".channel-meter-track i")).not.toBeNull());
    const left = within(tv.document.body).getByRole("meter", { name: "Niveau gauche" });
    const fill = left.querySelector("i")!;
    const inset = () => parseFloat(tv.getComputedStyle(fill).clipPath.split(" ")[1] ?? "");
    const signal = view.getByRole<HTMLButtonElement>("button", { name: "Changer le niveau TV" });
    expect(left.getAttribute("aria-valuetext")).toBe("4.0 PPM");
    expect(inset()).toBeCloseTo(60);
    // The captured document must paint the new level even before any animation frame.
    signal.click();
    expect(inset()).toBeCloseTo(20);
    expect(left.getAttribute("aria-valuetext")).toBe("7.0 PPM");
    view.getByRole<HTMLButtonElement>("button", { name: "Passer en PPM IIb" }).click();
    signal.click();
    expect(inset()).toBeCloseTo(60);
    expect(left.getAttribute("aria-valuetext")).toBe("0.0 dBr");
    canvasElement.dataset.tvProgrammeMetersChecked = "passed";
  },
};
