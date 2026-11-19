import { externalKey, listeningLabel, podcastListening } from "../home/external-listening-model";
import type { Episode, Podcast } from "./feed";

type Target = { feed: Podcast; episode: Episode };

/** Resolve the history's opaque feed key against this account's retained metadata. */
export async function historyPodcastEpisode(
  key: string,
  title: string,
  feeds: readonly Podcast[],
  refresh: (url: string) => Promise<Podcast | undefined>,
): Promise<Target | undefined> {
  const urls = Array.from(new Map(feeds.map((feed) => [feed.url, feed])).values());
  const names = await Promise.all(
    urls.map(async (feed) => ({
      url: feed.url,
      key: await externalKey(podcastListening(feed, { id: "history" })),
    })),
  );
  const url = names.find((row) => row.key === key)?.url;
  if (!url) return;
  const candidates = new Map<string, Target>();
  function add(feed: Podcast) {
    if (feed.url !== url) return;
    for (const episode of feed.episodes) {
      if (listeningLabel(episode.title, "Épisode sans titre", 256) === title)
        candidates.set(episode.id, { feed, episode });
    }
  }
  for (const feed of feeds) add(feed);
  if (candidates.size === 0) {
    const fresh = await refresh(url);
    if (fresh) add(fresh);
  }
  if (candidates.size === 1) return candidates.values().next().value;
}
