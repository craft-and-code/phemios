import type { AccountSession } from "../library/server";
import type { SourceId } from "../library/sources";
import { podcastUrl, type Episode, type Podcast } from "../podcasts/feed";
import type { Station } from "../radio/directory";

export type ExternalKind = "radio" | "podcast";
/** Exact immutable login and origin retained from the initiating Play gesture. */
export type ExternalOwner = { source: SourceId; owner: AccountSession };
export type ExternalSelection = {
  kind: ExternalKind;
  identity: string;
  group: string;
  title: string;
};
export type ExternalEvidence = {
  scope: ExternalOwner;
  selection: ExternalSelection;
  event_id: string;
  started_at: number;
  duration_ms: number;
};
/** Cumulative client declaration; never decoded-frame or physical-output evidence. */
export type ExternalReport = {
  kind: ExternalKind;
  event_id: string;
  key: string;
  title: string;
  started_at: number;
  duration_ms: number;
};
export const externalDay = 86_400_000;
/** Respect the server's UTF-8 byte bound without cutting a Unicode code point. */
function title(value: string, fallback: string) {
  let result = "",
    size = 0;
  for (const character of value.replace(/\p{Cc}/gu, " ").trim()) {
    const bytes = new TextEncoder().encode(character).byteLength;
    if (size + bytes > 512) break;
    size += bytes;
    result += character;
  }
  return result || fallback;
}
/** Radio totals use the directory UUID, independent of stream URLs. */
export function radioListening(station: Pick<Station, "uuid" | "name">): ExternalSelection {
  return {
    kind: "radio",
    identity: station.uuid,
    group: station.uuid,
    title: title(station.name, "Radio"),
  };
}
/** Episode changes own distinct visits while a canonical feed owns their totals. */
export function podcastListening(
  feed: Pick<Podcast, "url" | "title">,
  episode: Pick<Episode, "id">,
): ExternalSelection {
  const url = podcastUrl(feed.url);
  return {
    kind: "podcast",
    identity: JSON.stringify([url, episode.id]),
    group: url,
    title: title(feed.title, "Podcast"),
  };
}
/** Feed URLs stay in memory; only their SHA-256 identity is submitted to Aède. */
export async function externalKey(selection: ExternalSelection): Promise<string> {
  if (selection.kind === "radio") return selection.group;
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(selection.group));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
