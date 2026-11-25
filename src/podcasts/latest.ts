import type { Podcast, Episode } from "./feed";
/** Select by publication date; feeds without dates retain their supplied order. */
export function latestEpisode(episodes: readonly Episode[]): Episode | undefined {
  return episodes.reduce<Episode | undefined>(
    (latest, row) =>
      !latest || (Date.parse(row.date ?? "") || 0) > (Date.parse(latest.date ?? "") || 0)
        ? row
        : latest,
    undefined,
  );
}

/** Home shows the three subscriptions whose latest known publications are most recent. */
export function recentSubscriptions(feeds: readonly Podcast[]): Podcast[] {
  return [...feeds]
    .sort(
      (a, b) =>
        (Date.parse(latestEpisode(b.episodes)?.date ?? "") || 0) -
        (Date.parse(latestEpisode(a.episodes)?.date ?? "") || 0),
    )
    .slice(0, 3);
}
