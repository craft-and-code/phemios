import { expect, it, vi } from "vitest";
import { externalKey, podcastListening } from "../home/external-listening-model";
import { historyPodcastEpisode } from "./history-replay";
import type { Episode, Podcast } from "./feed";

const episode: Episode = {
  id: "episode-one",
  title: "A recorded episode",
  url: "https://audio.example.test/episode.mp3",
  date: null,
  duration: 300,
  summary: "",
};
const feed: Podcast = {
  url: "https://radio.example.test/feed",
  title: "Example show",
  author: "Example",
  episodes: [episode],
};
const feedKey = () => externalKey(podcastListening(feed, episode));

it("replays a retained preview and prefers the latest snapshot of the same episode", async () => {
  const refresh = vi.fn();
  const newest = { ...episode, url: "https://audio.example.test/new.mp3" };
  const result = await historyPodcastEpisode(
    await feedKey(),
    episode.title,
    [feed, { ...feed, episodes: [newest] }],
    refresh,
  );
  expect(result?.episode).toBe(newest);
  expect(refresh).not.toHaveBeenCalled();
});

it("refreshes only the locally known feed and uses an exact episode title", async () => {
  const refresh = vi.fn().mockResolvedValue(feed);
  const known = [{ ...feed, episodes: [] }];
  const target = await historyPodcastEpisode(await feedKey(), episode.title, known, refresh);
  expect(target?.episode).toBe(episode);
  expect(refresh).toHaveBeenCalledExactlyOnceWith(feed.url);
  expect(
    await historyPodcastEpisode("not-this-feed", episode.title, known, refresh),
  ).toBeUndefined();
  expect(refresh).toHaveBeenCalledOnce();
});

it("refuses to guess when two episode IDs share the same recorded label", async () => {
  const refresh = vi.fn();
  const ambiguous = { ...feed, episodes: [episode, { ...episode, id: "episode-two" }] };
  expect(
    await historyPodcastEpisode(await feedKey(), episode.title, [ambiguous], refresh),
  ).toBeUndefined();
  expect(refresh).not.toHaveBeenCalled();
});
