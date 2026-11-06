import { t } from "../i18n";
/** MusicBrainz life-span answer, admitted by Aède's existing source-identity policy. */
export interface ArtistActivity {
  active: boolean | null;
  kind: string | null;
  sourceId: string | null;
  fetchedAt: number;
  began?: string;
  ended?: string;
  homepage?: string;
}
/** A missing optional projection belongs to a legacy server or unknown source, not an inactive group. */
export function parseArtistActivity(value: unknown): ArtistActivity | undefined {
  if (value === undefined || value === null) return undefined;
  const row = value as Record<string, unknown>;
  const text = (v: unknown) =>
    v === null || (typeof v === "string" && v.length <= 512 && !/\p{Cc}/u.test(v));
  if (
    !row ||
    typeof row !== "object" ||
    Array.isArray(row) ||
    (row.active !== null && typeof row.active !== "boolean") ||
    !text(row.kind) ||
    !text(row.source_id) ||
    [row.began, row.ended, row.homepage].some((v) => v !== undefined && !text(v)) ||
    row.source !== "musicbrainz" ||
    !Number.isSafeInteger(row.fetched_at) ||
    Number(row.fetched_at) < 0 ||
    Number(row.fetched_at) > 8_640_000_000_000
  )
    throw Error(t("Catalogue Aède invalide."));
  return {
    active: row.active as boolean | null,
    kind: row.kind as string | null,
    sourceId: row.source_id as string | null,
    fetchedAt: Number(row.fetched_at),
    ...(typeof row.began === "string" && row.began ? { began: row.began } : {}),
    ...(typeof row.ended === "string" && row.ended ? { ended: row.ended } : {}),
    ...(typeof row.homepage === "string" && row.homepage ? { homepage: row.homepage } : {}),
  };
}
/** Person life-span describes life/death, never the duration of a musical career. */
export function artistActivityLabel(activity?: ArtistActivity): string {
  const kind = activity?.kind?.toLowerCase();
  if (kind === "person")
    return activity?.active === false
      ? t("Décédé")
      : activity?.active === true
        ? t("En vie")
        : t("Statut inconnu");
  if (!kind || !["group", "orchestra", "choir"].includes(kind)) return t("Activité inconnue");
  return activity?.active === true
    ? t("Actif")
    : activity?.active === false
      ? t("Inactif")
      : t("Activité inconnue");
}

/** Translate the provider vocabulary without presenting an unfamiliar type as a group. */
export function artistTypeLabel(kind?: string | null): string {
  const labels: Record<string, string> = {
    person: t("Personne"),
    group: t("Groupe"),
    orchestra: t("Orchestre"),
    choir: t("Chœur"),
    character: t("Personnage"),
    other: t("Autre"),
  };
  return kind ? (labels[kind.toLowerCase()] ?? kind) : t("Type non renseigné");
}
/** The same source dates have distinct meanings for a person and a band. */
export function artistDateLabels(kind?: string | null): readonly [string, string] {
  switch (kind?.toLowerCase()) {
    case "person":
      return [t("Naissance"), t("Décès")];
    case "group":
    case "choir":
    case "orchestra":
      return [t("Formation"), t("Séparation")];
    case "character":
      return [t("Création"), t("Fin")];
    default:
      return [t("Début"), t("Fin")];
  }
}
