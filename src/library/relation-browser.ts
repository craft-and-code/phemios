import { t } from "../i18n";
import { cdReference } from "../cd/model";
import { referenceSource } from "./sources";
import { record } from "./track-page";
import { musicEntityLink } from "./music-entity";

const reasons = {
  principal_artist: "Artiste principal",
  album_tracks: "Pistes de cette édition",
  labels: "Labels",
  release_group: "Groupe d’éditions",
  edition_credits: "Crédits d’édition",
  album: "Album de cette piste",
  recording: "Enregistrement de cette piste",
  track_credits: "Crédits des fichiers",
  recording_credits: "Crédits enrichis",
  work_credits: "Crédits de l’œuvre",
  same_recording: "Même enregistrement",
  same_work: "Autres enregistrements de l’œuvre",
  label_editions: "Éditions de ce label",
  complete_album: "Albums entièrement crédités",
  track_contributions: "Contributions aux pistes",
  discography: "Discographie",
  members: "Membres",
  bands: "Groupes et collaborations",
  collaborators: "Collaborations",
  tracks: "Pistes dans la bibliothèque",
  recordings: "Enregistrements dans la bibliothèque",
  works: "Œuvres",
  parents: "Œuvres dont cette pièce fait partie",
  movements: "Mouvements dans la bibliothèque",
  editions: "Éditions dans la bibliothèque",
} as const;

export interface RelationTarget {
  reference: string;
  title: string;
  detail?: string | undefined;
}
export interface RelationEdge extends RelationTarget {
  reason: keyof typeof reasons;
  detail: string;
  source: string | null;
  evidence: RelationTarget[];
}
export interface RelationBrowser extends RelationTarget {
  items: RelationEdge[];
  truncated: boolean;
}

export function isRelationReference(reference: string): boolean {
  return (
    /^(artist|release|track|recording|work|release_group|label):[^\p{Cc}]+$/u.test(reference) &&
    !cdReference(reference)
  );
}
export const relationsLink = (reference: string) =>
  `#/relations?ref=${encodeURIComponent(reference)}`;
export function relationDetailLink(reference: string): string {
  const key = reference.slice("artist:".length).replace(/^@phemios\/(local|server)\//, "");
  return musicEntityLink(
    reference,
    reference.startsWith("artist:") && key.startsWith("mbid:") ? "participations" : undefined,
  );
}

export function relationReason(reason: RelationEdge["reason"]): string {
  return t(reasons[reason]);
}
export function relationKind(reference: string): string {
  const kind = reference.split(":", 1)[0];
  return t(
    kind === "artist"
      ? "Artiste"
      : kind === "release"
        ? "Album"
        : kind === "track"
          ? "Piste"
          : kind === "recording"
            ? "Enregistrement"
            : kind === "work"
              ? "Œuvre"
              : kind === "release_group"
                ? "Groupe d’éditions"
                : "Label",
  );
}

/** Keep targets and every proof in the exact originating library. */
export function parseRelationBrowser(raw: unknown, expected: string): RelationBrowser {
  const body = record(raw);
  const invalid = () => Error(t("Relations musicales Aède invalides."));
  function target(raw: unknown): RelationTarget {
    const value = record(raw);
    const ref = value.reference;
    if (
      typeof ref !== "string" ||
      !isRelationReference(ref) ||
      referenceSource(ref) !== referenceSource(expected) ||
      typeof value.title !== "string" ||
      (value.detail !== undefined && typeof value.detail !== "string")
    )
      throw invalid();
    return { reference: ref, title: value.title, detail: value.detail as string | undefined };
  }
  const root = target(body);
  if (
    root.reference !== expected ||
    typeof body.truncated !== "boolean" ||
    !Array.isArray(body.items) ||
    body.items.length > 500
  )
    throw invalid();
  return {
    ...root,
    truncated: body.truncated,
    items: body.items.map((raw) => {
      const edge = record(raw);
      if (
        typeof edge.reason !== "string" ||
        !Object.hasOwn(reasons, edge.reason) ||
        typeof edge.detail !== "string" ||
        !(edge.source === null || typeof edge.source === "string") ||
        !Array.isArray(edge.evidence) ||
        edge.evidence.length > 3
      )
        throw invalid();
      return {
        ...target(edge),
        reason: edge.reason as RelationEdge["reason"],
        detail: edge.detail,
        source: edge.source,
        evidence: edge.evidence.map(target),
      };
    }),
  };
}

export function groupRelationEdges(edges: readonly RelationEdge[]) {
  const groups = new Map<RelationEdge["reason"], RelationEdge[]>();
  for (const edge of edges) {
    const held = groups.get(edge.reason);
    if (held) held.push(edge);
    else groups.set(edge.reason, [edge]);
  }
  return [...groups];
}
