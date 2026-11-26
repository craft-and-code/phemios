import { batch } from "solid-js";
import { createStore } from "solid-js/store";
import { t } from "../i18n";
import type { AccountSession, Annotation } from "./server";
import { referenceSource, type SourceId } from "./sources";
const annotationReference =
  /^(artist|release|track|recording|work|release_group|label|genre):[\s\S]+$/;
interface Options {
  session: (source: SourceId) => AccountSession | undefined;
  request: (source: SourceId, offset: number, session: AccountSession) => Promise<unknown>;
  clear: (source: SourceId) => void;
  publish: (source: SourceId, rows: readonly Annotation[]) => void;
}
/** Accept all canonical Aède entity kinds, even without a dedicated detail view.
 * Validate private values without interpreting note markup or fabricating absent ratings.
 */
export function parseAnnotation(raw: unknown, reference?: string): Annotation {
  const row = raw as Annotation;
  if (!row || typeof row !== "object" || Array.isArray(row))
    throw new Error(t("Réponse d’annotation Aède invalide."));
  if (typeof row.reference !== "string" || !annotationReference.test(row.reference))
    throw new Error(t("Référence d’annotation Aède invalide."));
  if (reference !== undefined && row.reference !== reference)
    throw new Error(t("L’annotation reçue ne correspond pas à l’élément demandé."));
  if (
    typeof row.loved !== "boolean" ||
    (row.preferred_edition !== undefined &&
      (typeof row.preferred_edition !== "boolean" || !row.reference.startsWith("release:"))) ||
    (row.catalogue_title !== undefined && typeof row.catalogue_title !== "string") ||
    (row.created_at !== undefined &&
      (!Number.isSafeInteger(row.created_at) || row.created_at < 0)) ||
    ((row.album_dsp !== undefined || row.album_dsp_revision !== undefined) &&
      (!row.reference.startsWith("release:") ||
        typeof row.album_dsp !== "string" ||
        new TextEncoder().encode(row.album_dsp).length > 8192 ||
        typeof row.album_dsp_revision !== "string" ||
        !/^[0-9a-f]{32}$/.test(row.album_dsp_revision))) ||
    (row.excluded_videos !== undefined &&
      (!row.reference.startsWith("release:") ||
        !Array.isArray(row.excluded_videos) ||
        row.excluded_videos.length > 256 ||
        row.excluded_videos.some((id) => typeof id !== "string" || !/^[a-f0-9]{16}$/.test(id)))) ||
    (row.album_hidden !== undefined &&
      (typeof row.album_hidden !== "boolean" || !row.reference.startsWith("track:"))) ||
    !(
      row.rating === null ||
      (Number.isInteger(row.rating) && row.rating >= 1 && row.rating <= 5)
    ) ||
    !(row.note === null || typeof row.note === "string") ||
    !Array.isArray(row.tags) ||
    row.tags.some((tag) => typeof tag !== "string")
  )
    throw new Error(t("Les valeurs d’annotation Aède sont invalides."));
  return row;
}
/** Aède always identifies the requested target outside the nullable annotation.
 * Validate that identity even for an empty response; a nested annotation must agree too.
 */
export function parseAnnotationResponse(raw: unknown, reference: string): Annotation | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !Object.hasOwn(raw, "annotation"))
    throw new Error(t("Réponse d’annotation Aède invalide."));
  const answer = raw as { reference: unknown; annotation: unknown };
  if (
    !Object.hasOwn(answer, "reference") ||
    typeof answer.reference !== "string" ||
    !annotationReference.test(answer.reference)
  )
    throw new Error(t("Référence d’annotation Aède invalide."));
  if (answer.reference !== reference)
    throw new Error(t("L’annotation reçue ne correspond pas à l’élément demandé."));
  return answer.annotation === null ? null : parseAnnotation(answer.annotation, reference);
}
/** Complete source snapshots are published only for the captured session/read generation.
 * Reset clears that source immediately; another source's private rows remain untouched.
 * Paging has a 1M-row / 100 MiB serialized bound and preserves confirmed concurrent edits.
 */
export function createAnnotationLoader(options: Options) {
  const epochs: Record<SourceId, number> = { local: 0, server: 0 },
    edits: Record<SourceId, Map<string, Annotation | null> | undefined> = {
      local: undefined,
      server: undefined,
    };
  const idle = { pending: false, error: "" };
  const [status, setStatus] = createStore<Record<SourceId, typeof idle>>({
    local: { ...idle },
    server: { ...idle },
  });
  let disposed = false;
  async function load(source: SourceId): Promise<void> {
    const session = options.session(source),
      ticket = ++epochs[source],
      current = () => !disposed && epochs[source] === ticket && options.session(source) === session;
    if (!session || disposed) return;
    const rows = new Map<string, Annotation>(),
      edited = new Map<string, Annotation | null>();
    edits[source] = edited;
    setStatus(source, { pending: true, error: "" });
    let offset = 0,
      total: number | undefined,
      scannedAt: number | undefined,
      revision: string | undefined,
      bytes = 0;
    try {
      while (current()) {
        const raw = await options.request(source, offset, session);
        if (!current()) return;
        const page = raw as {
          items: unknown[];
          total: number;
          offset: number;
          limit: number;
          scanned_at: number;
          annotation_revision?: string;
        };
        if (
          !page ||
          !Array.isArray(page.items) ||
          page.items.length > 200 ||
          !Number.isSafeInteger(page.total) ||
          page.total < offset + page.items.length ||
          page.total > 1000000 ||
          page.offset !== offset ||
          page.limit !== 200 ||
          !Number.isSafeInteger(page.scanned_at) ||
          page.scanned_at < 0 ||
          (page.annotation_revision !== undefined &&
            (typeof page.annotation_revision !== "string" ||
              !/^[0-9a-f]{16}$/.test(page.annotation_revision))) ||
          (total !== undefined &&
            (page.total !== total || page.annotation_revision !== revision)) ||
          (scannedAt !== undefined && page.scanned_at !== scannedAt)
        )
          throw new Error(t("Pagination des annotations incohérente."));
        total = page.total;
        scannedAt = page.scanned_at;
        revision = page.annotation_revision;
        bytes += new TextEncoder().encode(JSON.stringify(page.items)).byteLength;
        if (bytes > 100 * 1024 * 1024)
          throw new Error(t("Les annotations dépassent la limite de lecture de 100 Mio."));
        for (const value of page.items) {
          const row = parseAnnotation(value);
          if (referenceSource(row.reference) !== source || rows.has(row.reference))
            throw new Error(t("Pagination des annotations incohérente."));
          rows.set(row.reference, row);
        }
        offset += page.items.length;
        if (offset === total) {
          for (const [reference, row] of edited) {
            if (row === null) rows.delete(reference);
            else rows.set(reference, row);
          }
          batch(() => {
            options.clear(source);
            options.publish(source, [...rows.values()]);
            setStatus(source, idle);
          });
          return;
        }
        if (!page.items.length) throw new Error(t("Pagination des annotations incohérente."));
      }
    } catch (failure) {
      if (current()) {
        const message =
          failure instanceof Error ? failure.message : t("Annotations indisponibles.");
        setStatus(source, { pending: false, error: message });
      }
    } finally {
      if (epochs[source] === ticket) edits[source] = undefined;
    }
  }
  return {
    load,
    status: (source: SourceId) => status[source],
    reset(source: SourceId) {
      epochs[source]++;
      edits[source] = undefined;
      batch(() => {
        setStatus(source, idle);
        options.clear(source);
      });
    },
    updated(reference: string, row: Annotation | null) {
      edits[referenceSource(reference)]?.set(reference, row);
    },
    dispose() {
      disposed = true;
      epochs.local++;
      epochs.server++;
    },
  };
}
