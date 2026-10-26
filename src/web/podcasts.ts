import { podcastUrl } from "../podcasts/feed";
import { publicJson, publicText } from "./public-http";
/** Apple shares resolve to their exact show; ordinary RSS uses only its validated direct HTTPS address. */
export async function resolveWebPodcast(address: string, signal: AbortSignal): Promise<string> {
  const url = new URL(podcastUrl(address));
  if (url.hostname !== "podcasts.apple.com") return url.href;
  const id = /\/id([1-9]\d{0,15})(?:\/|$)/.exec(url.pathname)?.[1];
  if (!id) throw new Error("Lien Apple Podcasts invalide.");
  const value = await publicJson(`https://itunes.apple.com/lookup?id=${id}&entity=podcast`, signal);
  const rows = value.results;
  if (!Array.isArray(rows)) throw new Error("Réponse Apple Podcasts invalide.");
  const row = rows.find((row) => String(row.collectionId) === id && row.kind === "podcast");
  if (!row || typeof row.feedUrl !== "string")
    throw new Error("Flux RSS introuvable pour ce podcast.");
  return podcastUrl(row.feedUrl);
}
export const webPodcastFeed = (address: string, signal: AbortSignal) =>
  publicText(podcastUrl(address), signal);
