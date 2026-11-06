import { t } from "../i18n";
import { referenceSource, type SourceId } from "./sources";
import { record } from "./track-page";

export interface RelationText {
  note: string | null;
  tags: string[];
}
interface Endpoint {
  reference: string;
  title: string;
}
export interface AnnotatedRelation {
  id: string;
  kind: string;
  provenance: string;
  began: string | null;
  ended: string | null;
  from: Endpoint;
  to: Endpoint;
  available?: boolean;
  annotation: RelationText | null;
}
export interface RelationAnnotationPage {
  total: number;
  offset: number;
  limit: number;
  items: AnnotatedRelation[];
}
const invalid = () => Error(t("Annotations de relations Aède invalides."));
const nullable = (value: unknown) => value === null || typeof value === "string";
export const relationAnnotationsRoute = "/api/me/v1/relation-annotations";

function annotation(value: unknown): RelationText | null {
  if (value === null) return null;
  const row = record(value);
  if (
    !nullable(row.note) ||
    !Array.isArray(row.tags) ||
    !row.tags.every((tag) => typeof tag === "string")
  )
    throw invalid();
  return { note: row.note as string | null, tags: row.tags };
}

/** Each edge retains an opaque Aède ID and the same originating catalogue. */
export function parseRelationAnnotations(
  value: unknown,
  reference: string,
  offset: number,
): RelationAnnotationPage {
  return parsePage(value, reference, referenceSource(reference), offset);
}

/** The index contains saved annotations from the explicitly selected source. */
export function parseRelationAnnotationIndex(value: unknown, source: SourceId, offset: number) {
  return parsePage(value, null, source, offset);
}

function parsePage(
  value: unknown,
  reference: string | null,
  source: SourceId,
  offset: number,
): RelationAnnotationPage {
  const row = record(value);
  if (
    row.reference !== reference ||
    row.offset !== offset ||
    row.limit !== 50 ||
    !Number.isSafeInteger(row.total) ||
    Number(row.total) < 0 ||
    !Array.isArray(row.items) ||
    row.items.length !== Math.min(50, Math.max(0, Number(row.total) - offset))
  )
    throw invalid();
  const ids = new Set<string>();
  const endpoint = (value: unknown): Endpoint => {
    const end = record(value);
    if (
      typeof end.reference !== "string" ||
      !/^[a-z_]+:[^\p{Cc}]+$/u.test(end.reference) ||
      referenceSource(end.reference) !== source ||
      typeof end.title !== "string"
    )
      throw invalid();
    return { reference: end.reference, title: end.title };
  };
  const items = row.items.map((value): AnnotatedRelation => {
    const edge = record(value);
    if (
      typeof edge.id !== "string" ||
      !/^[0-9a-f]{16}$/.test(edge.id) ||
      ids.has(edge.id) ||
      typeof edge.kind !== "string" ||
      typeof edge.provenance !== "string" ||
      (reference === null && (typeof edge.available !== "boolean" || edge.annotation === null)) ||
      !nullable(edge.began) ||
      !nullable(edge.ended)
    )
      throw invalid();
    ids.add(edge.id);
    return {
      id: edge.id,
      kind: edge.kind,
      provenance: edge.provenance,
      began: edge.began as string | null,
      ended: edge.ended as string | null,
      from: endpoint(edge.from),
      to: endpoint(edge.to),
      available: edge.available !== false,
      annotation: annotation(edge.annotation),
    };
  });
  return { total: Number(row.total), offset, limit: 50, items };
}

export function parseSavedRelationAnnotation(value: unknown, id: string) {
  const row = record(value);
  if (row.id !== id) throw invalid();
  return annotation(row.annotation);
}
