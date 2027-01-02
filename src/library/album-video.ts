import { parseAnnotationResponse } from "./annotation-loading";
import { isAlbumVideo, type AlbumVideo } from "./album-video-model";
import { locale, t } from "../i18n";
import { openAlbumVideo, requestAede } from "../platform/desktop";
import { sourceCapabilities } from "./album-visibility";
import type { AccountSession } from "./server";
import { referenceSource } from "./sources";

export type AlbumVideoList = {
  items: readonly AlbumVideo[];
  compact: boolean;
  stream: boolean;
  excluded?: readonly string[];
};
const MAX_BYTES = 128 * 1024 * 1024;
const nibble = (code: number) => (code <= 57 ? code - 48 : code - 87);

function orderAlbumVideos(items: readonly AlbumVideo[]) {
  // A divided film has no album position, so it follows the numbered clips.
  return [...items].sort(
    (a, b) =>
      Number(!!a.listed_as_tracks) - Number(!!b.listed_as_tracks) ||
      a.name.localeCompare(b.name, locale(), { numeric: true }),
  );
}

/** List only the current release's admitted adjacent videos. */
export async function readAlbumVideos(reference: string, owner: AccountSession) {
  const source = referenceSource(reference);
  const capabilities = await sourceCapabilities(source, owner);
  if (!capabilities.includes("album_videos_v1")) return;
  const expanded = capabilities.includes("album_video_formats_v1");
  const result = await requestAede<{
    release: string;
    items: AlbumVideo[];
    chunk_encoding?: "hex";
  }>(
    "/api/v1/album-videos",
    { ref: reference, ...(expanded ? { formats: "all" } : {}) },
    "GET",
    null,
    source,
    owner,
  );
  if (
    !result ||
    result.release !== reference ||
    !Array.isArray(result.items) ||
    result.items.length > 32 ||
    result.items.some((row) => !isAlbumVideo(row) || (expanded && !row.mime))
  )
    throw Error(t("Liste de vidéos invalide."));
  const selection =
    capabilities.includes("album_video_visibility_v1") && result.items.length
      ? (parseAnnotationResponse(
          await requestAede(
            "/api/me/v1/annotation",
            { ref: reference },
            "GET",
            null,
            source,
            owner,
          ),
          reference,
        )?.excluded_videos ?? [])
      : undefined;
  return {
    ...(selection && { excluded: selection }),
    items: orderAlbumVideos(result.items),
    compact: result.chunk_encoding === "hex",
    stream: capabilities.includes("album_video_ranges_v1"),
  };
}

/** Prefer the authenticated range URL, retaining the bounded reader for older hosts. */
export async function openAlbumVideoMedia(
  reference: string,
  owner: AccountSession,
  list: AlbumVideoList,
  video: AlbumVideo,
  current: () => boolean,
  progress: (percent: number) => void,
  options: { compatible: boolean; signal: AbortSignal },
): Promise<{ url: string; meterable?: boolean; release: () => void } | undefined> {
  if (list.stream) {
    const stream = await openAlbumVideo(reference, video.id, owner, {
      extension: video.name.split(".").at(-1)!.toLowerCase(),
      ...options,
    });
    if (!current()) {
      stream?.release();
      return;
    }
    if (stream) return stream;
  }
  if (!current()) return;
  if (options.compatible)
    throw Error(t("Ce format nécessite GStreamer sur une version compatible de Phémios."));
  if (video.bytes > MAX_BYTES) throw Error(t("Fichier trop volumineux pour cette opération."));
  const data = new Uint8Array(video.bytes);
  const size = (list.compact ? 2 * 1024 : 512) * 1024;
  for (let offset = 0; offset < data.length; offset += size) {
    const chunk = await requestAede<{
      id: string;
      offset: number;
      next_offset: number | null;
      bytes?: number[];
      hex?: string;
    }>(
      "/api/v1/album-videos",
      {
        ref: reference,
        id: video.id,
        offset: String(offset),
        ...(list.compact ? { encoding: "hex" } : {}),
      },
      "GET",
      null,
      referenceSource(reference),
      owner,
    );
    if (!current()) return;
    const end = Math.min(offset + size, data.length);
    if (
      chunk?.id !== video.id ||
      chunk.offset !== offset ||
      chunk.next_offset !== (end < data.length ? end : null)
    )
      throw Error(t("Contenu de fichier incomplet."));
    if (list.compact) {
      const text = chunk.hex;
      if (typeof text !== "string" || text.length !== 2 * (end - offset) || /[^0-9a-f]/.test(text))
        throw Error(t("Contenu de fichier incomplet."));
      for (let position = offset, i = 0; position < end; position++, i += 2)
        data[position] = 16 * nibble(text.charCodeAt(i)) + nibble(text.charCodeAt(i + 1));
    } else {
      if (
        !Array.isArray(chunk.bytes) ||
        chunk.bytes.length !== end - offset ||
        chunk.bytes.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
      )
        throw Error(t("Contenu de fichier incomplet."));
      data.set(chunk.bytes, offset);
    }
    progress(Math.floor((end / data.length) * 100));
  }
  const mime =
    video.mime && /^video\/[a-z0-9.-]{1,40}$/.test(video.mime) ? video.mime : "video/mp4";
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  return { url, meterable: true, release: () => URL.revokeObjectURL(url) };
}
