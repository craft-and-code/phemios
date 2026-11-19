import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { RadioDialTicker } from "../../../src/components/RadioDialTicker";
import { fetchRadioHeadlines, parseRadioHeadlines } from "../../../src/radio/headlines";
import { RadioGenreChips } from "../../../src/components/RadioGenreChips";
import { RadioStationDisplay } from "../../../src/components/RadioStationDisplay";
import { activeRadioStation } from "../../../src/radio/dial-transport";
import { RadioStreamChips } from "../../../src/components/RadioStreamChips";
import { radioGenres } from "../../../src/radio/genres";
import { stationsByStream, type StreamFilters } from "../../../src/radio/stream-filters";

import { stationLogoBytes } from "../fixtures/station-logo";

const meta = { title: "Media/RadioTunerExtras" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const stations = [
  { codec: "mp3", bitrate: 128 },
  { codec: "MP3", bitrate: 320 },
  { codec: "AAC", bitrate: 128 },
  { codec: "AAC", bitrate: 192 },
  { codec: "", bitrate: 0 },
].map((stream, i) => ({
  ...stream,
  uuid: String(i),
  name: `Station ${i}`,
  country: "France",
  tags: i < 2 ? "rock" : "jazz",
}));

export const Narrow: Story = {
  render: () => {
    const [filters, setFilters] = createSignal<StreamFilters>({});
    const [title, setTitle] = createSignal<string>();
    const [available, setAvailable] = createSignal(true);
    const [country, setCountry] = createSignal("FR");
    const [fallback, setFallback] = createSignal<string[]>();
    const selectMadagascar = async () => {
      setAvailable(true);
      setCountry("MG");
      const titles = await fetchRadioHeadlines(
        "MG",
        "mg",
        new AbortController().signal,
        async (region, _language, query) => {
          const actualQuery = new URLSearchParams({ q: query ?? "" }).toString();
          if (query && region === "FR")
            return `<rss><channel><link>https://news.google.com/search?q=wrong&amp;gl=FR&amp;ceid=FR:fr</link>
              <item><title>Actualité du mauvais pays</title><source>Autre source</source></item>
            </channel></rss>`;
          if (query)
            return `<rss><channel><link>https://news.google.com/search?${actualQuery}&amp;gl=US&amp;ceid=US:en</link>
              <item><title>Madagascar coastal restoration</title><source>Le Journal</source></item>
            </channel></rss>`;
          return `<rss><channel><link>https://news.google.com/?gl=FR&amp;ceid=FR:fr</link>
            <item><title>Actualité française</title><source>Autre source</source></item>
          </channel></rss>`;
        },
        "fr",
      );
      setFallback(titles);
    };
    const headlines = () =>
      country() === "MG"
        ? fallback()
        : parseRadioHeadlines(
            `<rss><channel><link>https://news.google.com/?gl=FR&amp;ceid=FR:fr</link>
        <item><title>Un nouveau festival - Le Journal</title><source>Le Journal</source></item>
        <item><title>Réouverture du musée</title><source>La Gazette</source></item>
        <item><title>Un train de nuit</title><source>Le Quotidien</source></item>
        <item><title>Une quatrième actualité</title><source>Le Quotidien</source></item>
      </channel></rss>`,
            country(),
          );
    const live = activeRadioStation(stations[2], "playing");
    return (
      <div class="radio-tuner" style={{ "max-inline-size": "360px" }}>
        <RadioStationDisplay station={live} status="playing" loadLogo={() => stationLogoBytes()} />
        <button type="button" onClick={() => setTitle("Les Heures Bleues — Minuit")}>
          Titre court
        </button>
        <button
          type="button"
          onClick={() =>
            setTitle("Les Heures Bleues — Un titre très long pour le cadran de la radio")
          }
        >
          Titre long
        </button>
        <button type="button" onClick={() => setTitle(undefined)}>
          Retirer le titre
        </button>
        <button type="button" onClick={() => setCountry("GB")}>
          Choisir le Royaume-Uni
        </button>
        <button type="button" onClick={() => void selectMadagascar()}>
          Choisir Madagascar
        </button>
        <button type="button" onClick={() => setAvailable(false)}>
          Simuler un ancien pont
        </button>
        <button
          type="button"
          onClick={() => {
            setTitle("FM");
            setCountry("");
          }}
        >
          Titre très court sans actualités
        </button>
        <div class="radio-dial">
          <RadioDialTicker
            track={title()}
            country={country()}
            available={available()}
            headlines={available() ? headlines() : undefined}
            failed={false}
          />
          <div class="radio-dial-tuning">
            <svg class="radio-scale" viewBox="0 0 900 120" aria-hidden="true">
              {stations.map((_, i) => (
                <line x1={20 + i * 215} x2={20 + i * 215} y1="25" y2="90" />
              ))}
            </svg>
            <input class="radio-dial-input" type="range" aria-label="Cadran des stations" />
          </div>
        </div>
        <RadioStreamChips stations={stations} filters={filters()} onSelect={setFilters} />
        <RadioGenreChips
          genres={radioGenres(stations)}
          total={stations.length}
          selected={undefined}
          onSelect={() => {}}
        />
        <output aria-label="Flux affichés">{stationsByStream(stations, filters()).length}</output>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const formatGroup = canvas.getByRole("group", { name: "Format du flux" });
    const rateGroup = canvas.getByRole("group", { name: "Débit du flux" });
    const genreGroup = canvas.getByRole("group", { name: "Genres des radios" });
    const formats = within(formatGroup);
    const rates = within(rateGroup);
    expect(formatGroup.getBoundingClientRect().bottom).toBeLessThan(
      rateGroup.getBoundingClientRect().top,
    );
    expect(rateGroup.getBoundingClientRect().bottom).toBeLessThan(
      genreGroup.getBoundingClientRect().top,
    );
    expect(getComputedStyle(genreGroup.closest(".radio-genre-filter")!).borderTopStyle).toBe(
      "dashed",
    );
    const dial = canvasElement.querySelector(".radio-dial")!;
    const { width, height } = dial.getBoundingClientRect();
    expect(height).toBeCloseTo(2 + ((width - 2) * 120) / 900, 1);
    const tuner = dial.closest(".radio-tuner")!;
    expect(dial.getBoundingClientRect().right).toBeLessThan(tuner.getBoundingClientRect().right);
    const ratesTop = rateGroup.getBoundingClientRect().top;
    const stable = () => {
      expect(dial.getBoundingClientRect().height).toBeCloseTo(height);
      expect(rateGroup.getBoundingClientRect().top).toBeCloseTo(ratesTop);
    };
    const ticker = dial.querySelector<HTMLDivElement>(".radio-now-playing")!;
    const viewport = ticker.querySelector<HTMLDivElement>(".radio-now-playing-viewport")!;
    const original = () => viewport.querySelector(".radio-now-playing-track > span")!;
    const line = () => original().textContent ?? "";
    const copies = () => viewport.querySelectorAll(".radio-now-playing-track > span + span");
    expect(line()).toMatch(/^Actualités · France/);
    expect(line()).toContain("Un nouveau festival — Le Journal");
    expect(line()).toContain("Un train de nuit — Le Quotidien");
    expect(line()).not.toContain("Une quatrième actualité");
    await userEvent.click(canvas.getByRole("button", { name: "Titre court" }));
    expect(line().split("  •  ")).toEqual([
      "Les Heures Bleues — Minuit",
      "Actualités · France",
      "Un nouveau festival — Le Journal",
      "Les Heures Bleues — Minuit",
      "Réouverture du musée — La Gazette",
      "Les Heures Bleues — Minuit",
      "Un train de nuit — Le Quotidien",
    ]);
    const accent = [...original().querySelectorAll(".radio-ticker-music")];
    expect(accent.map((part) => part.textContent)).toEqual(
      Array(3).fill("Les Heures Bleues — Minuit"),
    );
    expect(getComputedStyle(accent[0]!).color).toBe("rgb(216, 243, 106)");
    expect(getComputedStyle(original().querySelector("span:not(.radio-ticker-music)")!).color).toBe(
      "rgb(255, 255, 255)",
    );
    expect(original()).toHaveAttribute("aria-hidden", "true");
    expect(
      viewport.querySelector(".sr-only")?.textContent?.split("Les Heures Bleues — Minuit"),
    ).toHaveLength(2);
    expect(dial.querySelectorAll(".radio-now-playing")).toHaveLength(1);
    stable();
    expect(ticker.getBoundingClientRect().width).toBeCloseTo(
      dial.getBoundingClientRect().width - 2,
    );
    expect(canvas.getByRole("slider").getBoundingClientRect().top).toBeGreaterThanOrEqual(
      ticker.getBoundingClientRect().bottom,
    );
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      await waitFor(() => {
        expect(copies()[0]).toHaveAttribute("aria-hidden", "true");
        const track = original().parentElement!;
        const distance = parseFloat(track.style.getPropertyValue("--radio-title-distance"));
        const first = original().getBoundingClientRect();
        const next = copies()[0]!.getBoundingClientRect();
        expect(-distance).toBeCloseTo(next.left - first.left, 1);
        expect(viewport.getAnimations({ subtree: true })).toHaveLength(1);
      });
      const first = original();
      const copy = copies()[0]!;
      const animation = viewport.getAnimations({ subtree: true })[0]!;
      const duration = Number(animation.effect!.getComputedTiming().duration);
      animation.pause();
      animation.currentTime = 0;
      const start = first.getBoundingClientRect();
      const gap = copy.getBoundingClientRect().left - start.right;
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThan(48);
      animation.currentTime = duration - 1;
      expect(copy.getBoundingClientRect().left).toBeCloseTo(start.left, 1);
      expect(first.getBoundingClientRect().right).toBeCloseTo(start.left - gap, 1);
      animation.currentTime = duration;
      expect(first.getBoundingClientRect().left).toBeCloseTo(start.left, 1);
      const reader = canvas.getByRole("region", { name: "Texte du cadran radio" });
      reader.focus({ preventScroll: true });
      animation.currentTime = duration / 2;
      const beforeArrow = first.getBoundingClientRect().left;
      await userEvent.keyboard("{ArrowRight}");
      expect(first.getBoundingClientRect().left).toBeLessThan(beforeArrow - 30);
      await userEvent.keyboard("{ArrowLeft}");
      expect(first.getBoundingClientRect().left).toBeCloseTo(beforeArrow, 1);
      animation.play();
      stable();
      const pause = canvas.getByRole("button", { name: "Suspendre le défilement du cadran" });
      const dialBounds = dial.getBoundingClientRect();
      const pauseIcon = pause.querySelector("svg")!.getBoundingClientRect();
      expect(pauseIcon.top - dialBounds.top).toBeCloseTo(dialBounds.right - pauseIcon.right);
      expect(getComputedStyle(pause).borderTopWidth).toBe("0px");
      expect(pause.getBoundingClientRect().width).toBeGreaterThanOrEqual(24);
      expect(pause.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
      expect(pause.getBoundingClientRect().bottom).toBeLessThanOrEqual(dialBounds.bottom);
      await userEvent.click(pause);
      expect(pause).toHaveAttribute("aria-pressed", "true");
      expect(viewport.getAnimations({ subtree: true })).toHaveLength(0);
      expect(copies()).toHaveLength(0);
      expect(viewport).toHaveAttribute("tabindex", "0");
      stable();
      await userEvent.click(pause);
    } else {
      expect(viewport.getAnimations({ subtree: true })).toHaveLength(0);
      expect(copies()).toHaveLength(0);
    }
    await userEvent.click(canvas.getByRole("button", { name: "Titre long" }));
    expect(line()).toMatch(/^Les Heures Bleues — Un titre très long/);
    expect(line()).toContain("Le Journal");
    stable();
    await userEvent.click(canvas.getByRole("button", { name: "Retirer le titre" }));
    expect(line()).toMatch(/^Actualités · France/);
    expect(line()).not.toContain("Les Heures Bleues");
    expect(original().querySelector(".radio-ticker-music")).toBeNull();
    stable();
    await userEvent.click(canvas.getByRole("button", { name: "Titre court" }));
    await userEvent.click(canvas.getByRole("button", { name: "Choisir le Royaume-Uni" }));
    expect(line()).toBe("Les Heures Bleues — Minuit  •  Aucun titre disponible pour ce pays.");
    await userEvent.click(canvas.getByRole("button", { name: "Choisir Madagascar" }));
    await waitFor(() =>
      expect(line()).toBe(
        "Les Heures Bleues — Minuit  •  Actualités · Madagascar  •  Madagascar coastal restoration — Le Journal",
      ),
    );
    stable();
    await userEvent.click(canvas.getByRole("button", { name: "Simuler un ancien pont" }));
    expect(line()).toBe(
      "Les Heures Bleues — Minuit  •  Fil d’actualité indisponible dans cette version.",
    );
    stable();
    await userEvent.click(canvas.getByRole("button", { name: "Titre très court sans actualités" }));
    expect(line()).toBe("FM");
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      await waitFor(() => {
        const repeated = copies();
        expect(repeated.length).toBeGreaterThan(1);
        expect(repeated[repeated.length - 1]!.getBoundingClientRect().right).toBeGreaterThan(
          viewport.getBoundingClientRect().right,
        );
      });
    stable();
    await userEvent.click(formats.getByRole("button", { name: "MP3 · 2" }));
    expect(canvas.getByText("EN ÉCOUTE")).toBeVisible();
    expect(canvas.getByText("Station 2")).toBeVisible();
    await waitFor(() => expect(canvasElement.querySelector(".radio-display img")).toBeVisible());
    expect(rates.queryByRole("button", { name: "192 kbit/s · 1" })).toBeNull();
    await userEvent.click(rates.getByRole("button", { name: "128 kbit/s · 1" }));
    expect(canvas.getByLabelText("Flux affichés")).toHaveTextContent("1");
    await userEvent.click(formats.getByRole("button", { name: "Tous · 2" }));
    expect(canvas.getByLabelText("Flux affichés")).toHaveTextContent("2");
    canvasElement.dataset.radioExtrasChecked = "passed";
  },
};

export const GenreOverflow: Story = {
  render: () => {
    const [wide, setWide] = createSignal(false);
    const [selected, setSelected] = createSignal<string>();
    return (
      <>
        <button type="button" onClick={() => setWide(!wide())}>
          Changer la largeur
        </button>
        <div class="radio-tuner" style={{ "inline-size": wide() ? "min(100%, 860px)" : "300px" }}>
          <RadioGenreChips
            genres={radioGenres(
              stations.map((station) => ({
                ...station,
                tags: "blues, classique, jazz, metal, pop, rock, soul",
              })),
            )}
            total={stations.length}
            selected={selected()}
            onSelect={setSelected}
          />
        </div>
        <output aria-label="Genre sélectionné">{selected()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = canvas.getByRole("group", { name: "Genres des radios" });
    const expand = () => canvas.getByRole("button", { name: "Afficher tous les genres" });
    const collapse = () => canvas.getByRole("button", { name: "Replier les genres" });
    const visibleChips = () => Array.from(group.querySelectorAll("button:not([inert])"));
    const firstRow = () => {
      const chips = visibleChips();
      const rowTop = chips[0]!.getBoundingClientRect().top;
      expect(chips.every((chip) => Math.abs(chip.getBoundingClientRect().top - rowTop) < 1)).toBe(
        true,
      );
    };
    await waitFor(() => expect(expand()).toBeVisible());
    expect(expand()).toHaveAttribute("aria-expanded", "false");
    expect(visibleChips().length).toBeLessThan(8);
    firstRow();
    const first = visibleChips().map((chip) => chip.getBoundingClientRect());
    const chevron = expand().getBoundingClientRect();
    const sameRow = () => {
      first.forEach((position, index) => {
        const current = visibleChips()[index]!.getBoundingClientRect();
        expect(current.x).toBeCloseTo(position.x);
        expect(current.y).toBeCloseTo(position.y);
      });
      const toggle = canvas.getByRole("button", {
        name: /^(Afficher tous les|Replier les) genres$/,
      });
      expect(toggle.getBoundingClientRect().x).toBeCloseTo(chevron.x);
      expect(toggle.getBoundingClientRect().y).toBeCloseTo(chevron.y);
    };
    const panel = group.parentElement!;
    const foldedHeight = panel.getBoundingClientRect().height;
    expand().focus();
    await userEvent.keyboard("{Enter}");
    expect(collapse()).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(visibleChips()).toHaveLength(8));
    sameRow();
    const duration = parseFloat(getComputedStyle(panel).transitionDuration);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) expect(duration).toBe(0);
    else expect(duration).toBeGreaterThan(0);
    await waitFor(() => {
      expect(panel.getBoundingClientRect().height).toBeCloseTo(
        group.getBoundingClientRect().height,
      );
      expect(panel.getBoundingClientRect().height).toBeGreaterThan(foldedHeight);
      expect(getComputedStyle(collapse().querySelector("svg")!).getPropertyValue("rotate")).toBe(
        "90deg",
      );
    });
    sameRow();
    const soul = within(group).getByRole("button", { name: "Soul · 5" });
    await userEvent.click(soul);
    expect(soul).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(collapse());
    await waitFor(() => {
      firstRow();
      sameRow();
      expect(panel.getBoundingClientRect().height).toBeCloseTo(foldedHeight);
      expect(getComputedStyle(expand().querySelector("svg")!).getPropertyValue("rotate")).toBe(
        "0deg",
      );
    });
    expect(canvas.getByLabelText("Genre sélectionné")).toHaveTextContent("soul");
    const held = group.querySelector('button[aria-pressed="true"]')!;
    expect(held).toHaveTextContent("Soul · 5");
    expect(held).toHaveAttribute("inert");
    expect(held).toHaveAttribute("aria-hidden", "true");
    await userEvent.click(canvas.getByRole("button", { name: "Changer la largeur" }));
    if (window.innerWidth > 900) {
      await waitFor(() =>
        expect(canvas.queryByRole("button", { name: "Afficher tous les genres" })).toBeNull(),
      );
      expect(within(group).getByRole("button", { name: "Soul · 5" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      firstRow();
    }
    canvasElement.dataset.radioGenreOverflowChecked = "passed";
  },
};
