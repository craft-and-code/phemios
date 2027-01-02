import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { createSignal } from "solid-js";
import { changeLanguage } from "../../../src/i18n";
import { HistoryNowPlaying } from "../../../src/components/HistoryNowPlaying";
import { HistoryExternalRow } from "../../../src/components/HistoryExternalRow";
import { PlaybackPodcast } from "../../../src/components/PlaybackPodcast";
import { PodcastPlayerBarView } from "../../../src/components/PodcastPlayerBarView";
import { createPodcastPlayback, type PodcastMedia } from "../../../src/podcasts/playback";

const meta = { title: "Media/PodcastPlayback" } satisfies Meta;
export default meta;

const episode = {
  id: "example",
  title: "Le chemin du retour",
  url: "https://example.test/episode.mp3",
  date: "2026-10-01T12:00:00Z",
  duration: 90,
  summary: "Un épisode de démonstration.",
};
const previousEpisode = { ...episode, id: "previous", title: "L’épisode précédent" };
const feed = {
  url: "https://example.test/feed",
  title: "Exemple de podcast",
  author: "Studio Exemple",
  image:
    "data:image/svg+xml," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#27434d"/><circle cx="58" cy="62" r="33" fill="#d2de99"/></svg>',
    ),
  episodes: [episode, previousEpisode],
};

export const Listening: StoryObj<typeof meta> = {
  render: () => {
    const [current, open] = createSignal(false),
      [amplitude, setAmplitude] = createSignal(0.1);
    const controller = createPodcastPlayback(
      async () => {},
      () => {
        let playing: Parameters<PodcastMedia["callbacks"]>[0] = () => {};
        let clock: Parameters<PodcastMedia["callbacks"]>[1] = () => {};
        return {
          sample: (target) => {
            target.fill(amplitude());
            return true;
          },
          source: () => {},
          play: async () => {
            playing("playing");
            clock(33, 90);
          },
          pause: () => {},
          release: () => {},
          volume: () => {},
          seek: () => {},
          callbacks: (status, time) => {
            playing = status;
            clock = time;
          },
        };
      },
    );
    void controller.start(feed, episode);
    return (
      <section
        onClick={(event) => {
          if (
            event.target instanceof Element &&
            event.target.closest("[data-view-toggle='playback']")
          ) {
            event.preventDefault();
            open(!current());
          }
        }}
      >
        <div class="playback-main" style={{ height: "360px" }}>
          <div class="playback-stage">
            <PlaybackPodcast podcast={feed} episode={episode} />
          </div>
        </div>
        <button onClick={() => setAmplitude(0.9)}>Increase podcast signal</button>
        <PodcastPlayerBarView player={controller} playbackView={current()} />
        <HistoryNowPlaying
          item={{ title: episode.title }}
          kind="podcast"
          context={feed.title}
          paused={controller.status() === "paused"}
          disabled={false}
          onResume={() => void controller.resume()}
        />
        <ul class="personal-list">
          <HistoryExternalRow
            kind="podcast"
            name={feed.title}
            onPlay={() => void controller.start(feed, episode)}
            onEpisode={(title) => {
              const selected = feed.episodes.find((row) => row.title === title);
              if (selected) void controller.start(feed, selected);
            }}
            items={[episode.title, "L’épisode précédent"]}
            at={1_790_000_000}
            duration={14_000}
          />
        </ul>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const footer = canvas.getByRole("contentinfo", { name: "Lecture podcast" });
    const station = within(footer);
    const heading = canvas.getByRole("heading", { name: episode.title });
    expect(heading).toBeVisible();
    expect(canvas.getByText("Podcast").innerText).toBe("PODCAST");
    await waitFor(() => {
      const img = footer.querySelector<HTMLImageElement>(".idle-cover img");
      expect(img?.naturalWidth).toBe(120);
    });
    const bars = () => Array.from(footer.querySelectorAll<HTMLElement>(".playing-bars > span"));
    await waitFor(() => expect(bars()).toHaveLength(4));
    await waitFor(() =>
      expect(Math.max(...bars().map((bar) => bar.getBoundingClientRect().height))).toBeGreaterThan(
        3,
      ),
    );
    const height = Math.max(...bars().map((bar) => bar.getBoundingClientRect().height));
    await userEvent.click(canvas.getByRole("button", { name: "Increase podcast signal" }));
    await waitFor(() =>
      expect(Math.max(...bars().map((bar) => bar.getBoundingClientRect().height))).toBeGreaterThan(
        height + 2,
      ),
    );
    const indicator = footer.querySelector(".playing-bars")!.getBoundingClientRect(),
      title = footer.querySelector(".playing-title-placeholder")!.getBoundingClientRect();
    expect(indicator.right).toBeLessThanOrEqual(title.left);
    expect(Math.abs(indicator.y + indicator.height / 2 - title.y - title.height / 2)).toBeLessThan(
      1,
    );
    const output = station.getByRole("button", { name: "Réglages audio" });
    const open = station.getByRole("link", { name: "Ouvrir la vue Lecture" });
    const seek = station.getByRole("slider", { name: "Position de lecture" });
    expect(output).toBeDisabled();
    expect(getComputedStyle(output).borderTopWidth).toBe("0px");
    const current = within(canvasElement.querySelector(".history-current")!);
    expect(current.getByText("Écoute en cours")).toBeVisible();
    expect(current.getByText(feed.title)).toBeVisible();
    await userEvent.click(station.getByRole("button", { name: "Mettre en pause" }));
    await waitFor(() =>
      expect(bars().map((bar) => bar.getBoundingClientRect().height)).toEqual([2, 2, 2, 2]),
    );
    expect(current.getByText("En pause")).toBeVisible();
    expect(current.queryByText("Écoute en cours")).toBeNull();
    changeLanguage("en");
    await waitFor(() => expect(current.getByText("Paused")).toBeVisible());
    changeLanguage("fr");
    await userEvent.click(current.getByRole("button", { name: episode.title }));
    await waitFor(() =>
      expect(station.getByRole("button", { name: "Mettre en pause" })).toBeVisible(),
    );
    expect(current.getByText("Écoute en cours")).toBeVisible();
    expect(current.queryByText("En pause")).toBeNull();

    await userEvent.click(open);
    expect(open).toHaveAttribute("aria-current", "page");
    const showLink = canvas.getByRole("link", { name: feed.title });
    expect(showLink).toHaveAttribute("href", "#/podcasts?feed=" + encodeURIComponent(feed.url));
    const bounds = footer.getBoundingClientRect();
    for (const control of [output, open, seek]) {
      const rect = control.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(bounds.left);
      expect(rect.right).toBeLessThanOrEqual(bounds.right);
      expect(rect.bottom).toBeLessThanOrEqual(bounds.bottom);
    }
    const details = canvasElement.querySelector("details")!;
    expect(details.open).toBe(false);
    await userEvent.click(canvas.getByText("Épisodes écoutés"));
    expect(details.open).toBe(true);
    const previous = within(details).getByRole("button", { name: previousEpisode.title });
    await userEvent.click(previous);
    await waitFor(() => expect(station.getByText(previousEpisode.title)).toBeVisible());
    const group = within(details.closest(".history-external-row")!);
    await userEvent.click(group.getByRole("button", { name: feed.title }));
    await waitFor(() => expect(station.getByText(episode.title)).toBeVisible());
    const last = details.querySelector("li:last-child")!;
    expect(getComputedStyle(last).borderBottomWidth).toBe("0px");
    expect(getComputedStyle(last.closest(".history-external-row")!).borderBottomWidth).toBe("1px");
    expect(details.textContent).toContain("L’épisode précédent");
    canvasElement.dataset.podcastPlayback = "passed";
  },
};
