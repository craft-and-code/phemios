import type { MtvBookmark } from "./bookmark";
import { publicJson } from "../web/public-http";
import { t } from "../i18n";
const origin = "https://wantmymtv.org";
const channelNames: Record<string, string> = {
  "1stday": "MTV — premier jour",
  "70s": "MTV 70s",
  "80s": "MTV 80s",
  "90s": "MTV 90s",
  "2000s": "MTV 2000s",
  "2010s": "MTV 2010s",
  "2020s": "MTV 2020s",
  raps: "Yo! MTV Raps",
  metal: "Headbangers Ball",
  unplugged: "Unplugged + Live Sessions",
  trl: "Total Request Live",
  amp: "MTV Amp",
  "120minutes": "120 Minutes",
  mtv2: "MTV2",
  mtvuk: "MTV UK",
  vh1smooth: "VH1 Smooth",
  soultrain: "Soul Train",
  popupvideo: "Pop-Up Video",
  liveaid: "Live Aid",
  commercials: "Publicités MTV",
  country: "MTV Country",
  club: "Club MTV",
  citypop: "City Pop",
  makingthevideo: "Making the Video",
  tinydesk: "Tiny Desk",
  topofthepops: "Top of the Pops",
  springbreak: "Spring Break",
  sonidolatino: "Sonido Latino",
};
export interface MtvCatalog {
  videos?: Record<string, string[]>;
  yearVideos?: Record<string, string[]>;
  years: number[];
  channels: { value: string; label: string }[];
}
const object = (raw: unknown): Record<string, unknown> => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw Error(t("Catalogue MTV invalide."));
  return raw as Record<string, unknown>;
};
/** Only nonempty public playlists enter the selectors. No remote executable configuration is imported. */
export function parseMtvCatalog(years: unknown, channels: unknown): MtvCatalog {
  const nonempty = (value: unknown) =>
    Array.isArray(value) &&
    value.some((id) => typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id));
  const clips = (raw: unknown) =>
    Object.fromEntries(
      Object.entries(object(raw)).map(([key, value]) => [
        key,
        Array.isArray(value)
          ? [
              ...new Set(
                value.filter(
                  (id): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id),
                ),
              ),
            ].slice(0, 50000)
          : [],
      ]),
    );
  return {
    videos: clips(channels),
    yearVideos: clips(years),
    years: Object.entries(object(years))
      .filter(
        ([year, ids]) =>
          /^\d{4}$/.test(year) && Number(year) >= 1900 && Number(year) <= 2100 && nonempty(ids),
      )
      .map(([year]) => Number(year))
      .sort((a, b) => a - b),
    channels: Object.entries(object(channels))
      .filter(([key, ids]) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(key) && nonempty(ids))
      .map(([value]) => ({ value, label: channelNames[value] ?? value.replaceAll("_", " ") }))
      .sort((a, b) =>
        a.value === "1stday" ? -1 : b.value === "1stday" ? 1 : a.label.localeCompare(b.label),
      ),
  };
}
/** This explicit view fetches two fixed public manifests anonymously with bounded responses. */
export async function readMtvCatalog(signal: AbortSignal): Promise<MtvCatalog> {
  const [years, channels] = await Promise.all([
    publicJson(`${origin}/public/time-machine.json?v=1`, signal),
    publicJson(`${origin}/public/mtv-playlists.json`, signal),
  ]);
  return parseMtvCatalog(years, channels);
}

/** Year programmes are separate curated sets, never an inferred year/channel intersection. */
export function mtvPlaylist(
  catalog: MtvCatalog | undefined,
  channel: string,
  year?: number,
): readonly string[] {
  return year === undefined
    ? (catalog?.videos?.[channel] ?? [])
    : (catalog?.yearVideos?.[String(year)] ?? []);
}
/** Browser fallback uses the official embedded playlist and keeps source controls/branding intact. */
export function youtubePlaylistUrl(ids: readonly string[], bookmark?: MtvBookmark): string {
  if (!ids.length || ids.some((id) => !/^[-_A-Za-z0-9]{11}$/.test(id)))
    throw Error(t("Sélection MTV invalide."));
  const restore = bookmark && ids.includes(bookmark.id) ? bookmark : undefined;
  const url = new URL(`https://www.youtube-nocookie.com/embed/${restore?.id ?? ids[0]}`);
  url.search = new URLSearchParams({
    autoplay: "1",
    ...(restore ? { start: String(Math.floor(restore.position)) } : {}),
    enablejsapi: "1",
    playsinline: "1",
    loop: "1",
    rel: "0",
    playlist: ids.slice(0, 200).join(","),
  }).toString();
  return url.href;
}
