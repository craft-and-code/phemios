import type { AccountSession } from "../library/server";
import type { SourceId } from "../library/sources";
import { podcastUrl, type Episode, type Podcast } from "../podcasts/feed";
import type { Station } from "../radio/directory";

export type VideoPlaybackStatus = "playing" | "paused" | "ended" | "error" | "idle";
export type ExternalKind = "radio" | "podcast" | "video";
/** Exact immutable login and origin retained from the initiating Play gesture. */
export type ExternalOwner = { source: SourceId; owner: AccountSession };
export type ExternalSelection = {
  artist?: string;
  album?: string;
  kind: ExternalKind;
  identity: string;
  group: string;
  broadcasts?: string[];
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
  artist?: string;
  album?: string;
  broadcasts?: string[];
  kind: ExternalKind;
  event_id: string;
  key: string;
  title: string;
  started_at: number;
  duration_ms: number;
};
export const externalDay = 86_400_000;
const utf8 = new TextEncoder();
/** Respect the server's UTF-8 byte bound without cutting a Unicode code point. */
export function listeningLabel(value: string, fallback: string, limit = 512) {
  const text = value.replace(/\p{Cc}/gu, " ").trim();
  const { read } = utf8.encodeInto(text, new Uint8Array(limit));
  return text.slice(0, read) || fallback;
}
/** Radio totals use the directory UUID, independent of stream URLs. */
export function radioListening(station: Pick<Station, "uuid" | "name">): ExternalSelection {
  return {
    kind: "radio",
    identity: station.uuid,
    group: station.uuid,
    title: listeningLabel(station.name, "Radio"),
  };
}
/** Episode changes own distinct visits while a canonical feed owns their totals. */
export function podcastListening(
  feed: Pick<Podcast, "url" | "title">,
  episode: Pick<Episode, "id"> & Partial<Pick<Episode, "title">>,
): ExternalSelection {
  const url = podcastUrl(feed.url);
  return {
    kind: "podcast",
    identity: JSON.stringify([url, episode.id]),
    group: url,
    title: listeningLabel(feed.title, "Podcast"),
    ...(episode.title
      ? { broadcasts: [listeningLabel(episode.title, "Épisode sans titre", 256)] }
      : {}),
  };
}
/** Feed URLs and video references stay in memory; Aède receives only their SHA-256 identity. */
export async function externalKey(selection: ExternalSelection): Promise<string> {
  if (selection.kind === "radio") return selection.group;
  const bytes = await crypto.subtle.digest("SHA-256", utf8.encode(selection.group));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
