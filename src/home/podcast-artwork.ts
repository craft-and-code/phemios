import { externalKey, podcastListening } from "./external-listening-model";
import type { Podcast } from "../podcasts/feed";
export const podcastArtworkKey = (feed: Podcast) =>
  externalKey(podcastListening(feed, { id: "artwork" }));
/** Join statistics' anonymous feed identities to already retained public cover metadata. */
export async function podcastArtworkIndex(feeds: readonly Podcast[]): Promise<Map<string, string>> {
  return new Map(
    await Promise.all(
      feeds
        .filter((feed) => feed.image)
        .map(async (feed) => [await podcastArtworkKey(feed), feed.image!] as const),
    ),
  );
}
