import { t } from "../i18n";
import { parseAlbum } from "../library/server";
import { isAlbumVideo } from "../library/album-video-model";
import { engineReference, type SourceId } from "../library/sources";
import { snapshot, cachedSnapshot, type TagRow } from "./model";
export function qualifyTagReference(ref: string, source: SourceId) {
  const raw = engineReference(ref, source);
  return `${raw.slice(0, raw.indexOf(":") + 1)}@phemios/${source}/${raw.slice(raw.indexOf(":") + 1)}`;
}
/** Cache provenance is explicit; only an exact file read may supply a writable revision. */
export function readTagRows(
  raw: unknown,
  references: readonly string[],
  source: SourceId,
  allowCached = false,
) {
  const response = raw as {
    items: {
      reference: string;
      file_name: string;
      cover_reference?: string | null;
      snapshot: unknown;
      cached?: boolean;
      read_only?: string | null;
      video?: unknown;
      album?: unknown;
    }[];
    errors: { message: string }[];
    requires_approval: boolean;
  };
  if (
    !response ||
    !Array.isArray(response.items) ||
    !Array.isArray(response.errors) ||
    !response.errors.every((e) => e && typeof e.message === "string") ||
    typeof response.requires_approval !== "boolean"
  )
    throw Error(t("Réponse de tags invalide."));
  const expected = new Set(references);
  const rows: TagRow[] = response.items.map((item) => {
    if (
      !item ||
      typeof item.reference !== "string" ||
      !expected.delete(qualifyTagReference(item.reference, source)) ||
      typeof item.file_name !== "string" ||
      (item.cached !== undefined && typeof item.cached !== "boolean") ||
      (item.cached === true && !allowCached) ||
      (item.cover_reference != null &&
        (typeof item.cover_reference !== "string" ||
          !item.cover_reference.startsWith("release:"))) ||
      (item.read_only != null && typeof item.read_only !== "string")
    )
      throw Error(t("Réponse de tags invalide."));
    const original =
      item.cached === true && allowCached ? cachedSnapshot(item.snapshot) : snapshot(item.snapshot);
    const album = item.album ? parseAlbum(item.album) : undefined;
    if (
      item.video !== undefined &&
      (!isAlbumVideo(item.video) ||
        !album ||
        album.reference !== qualifyTagReference(item.cover_reference ?? "", source))
    )
      throw Error(t("Réponse de tags invalide."));
    const playback =
      album && isAlbumVideo(item.video)
        ? {
            reference: `video:@phemios/${source}/${item.video.id}`,
            title: original.fields.title?.[0] ?? item.file_name,
            artist: album.artistName ?? original.fields.artist?.[0] ?? "",
            album,
            number: 1,
            albumTotal: 1,
            video: { item: item.video, stream: true, compact: true },
          }
        : undefined;
    return {
      reference: qualifyTagReference(item.reference, source),
      file_name: item.file_name,
      snapshot: original,
      draft: { ...original.fields },
      ...(item.read_only ? { readOnly: item.read_only } : {}),
      ...(playback ? { playback } : {}),
      ...(item.cover_reference
        ? { cover_reference: qualifyTagReference(item.cover_reference, source) }
        : {}),
    };
  });
  return {
    rows,
    errors: response.errors.map((row) => row.message),
    missing: expected.size,
    approval: response.requires_approval,
  };
}
