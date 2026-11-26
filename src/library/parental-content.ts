import { engineReference, referenceSource, type SourceId } from "./sources";
import type { Artist, Album } from "./types";
import type { ParentalPolicy } from "./parental-controls";
import { t } from "../i18n";
export function parentalContent(policy: ParentalPolicy) {
  return [
    ...new Set([
      ...policy.blocked_artists,
      ...(policy.blocked_albums ?? []),
      ...(policy.blocked_tracks ?? []),
    ]),
  ];
}
/** Exact selected entities remain distinct: an album does not become an artist restriction. */
export function changeParentalContent(
  policy: ParentalPolicy,
  reference: string,
  blocked: boolean,
): ParentalPolicy {
  const kind = reference.split(":", 1)[0];
  const field =
    kind === "artist"
      ? "blocked_artists"
      : kind === "release"
        ? "blocked_albums"
        : kind === "track"
          ? "blocked_tracks"
          : undefined;
  if (!field || !reference.slice(kind!.length + 1) || reference.includes(":@phemios/"))
    throw Error(t("Élément à masquer invalide."));
  if (policy[field] === undefined && blocked)
    throw Error(t("Mettez à jour Aède pour masquer ce type d’élément."));
  const current = policy[field] ?? [];
  const values = blocked
    ? [...new Set([...current, reference])]
    : current.filter((ref) => ref !== reference);
  if (values.length > (kind === "track" ? 1024 : 256))
    throw Error(t("La limite d’éléments masqués est atteinte."));
  return { ...policy, [field]: values };
}

export function parentalContentLabel(
  reference: string,
  source: SourceId,
  artists: readonly Pick<Artist, "reference" | "name">[],
  albums: readonly Pick<Album, "reference" | "title">[],
): string {
  return (
    artists.find(
      (row) =>
        referenceSource(row.reference) === source &&
        engineReference(row.reference, source) === reference,
    )?.name ??
    albums.find(
      (row) =>
        referenceSource(row.reference) === source &&
        engineReference(row.reference, source) === reference,
    )?.title ??
    reference
  );
}
