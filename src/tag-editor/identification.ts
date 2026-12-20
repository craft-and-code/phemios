import { createEffect, createSignal } from "solid-js";
import { t } from "../i18n";
import { qualifyTagReference, readTagRows } from "./read";
import {
  parseMatches,
  parseEditions,
  parsePositions,
  type RecordingMatch,
  type Edition,
  type Position,
} from "./identification-model";
import type { Fields, TagRow } from "./model";
import type { TagEditorScope } from "./controller";
/** Acoustic candidates retained for one admitted file revision. */
export interface Analysis {
  reference: string;
  revision: string;
  matches: RecordingMatch[];
}
/** Acoustic choices are account/file-revision scoped and can only stage an explicit proposal. */
export function createTagIdentification(options: {
  scope: () => TagEditorScope;
  rows: () => TagRow[];
  writable: () => boolean;
  run: <T>(work: (scope: TagEditorScope, current: () => boolean) => Promise<T>) => Promise<T>;
  request: (path: string, body: unknown, scope: TagEditorScope) => Promise<unknown>;
  supported?: (scope: TagEditorScope) => Promise<boolean>;
  adopt: (row: TagRow) => void;
  stage: (reference: string, fields: Fields, revision: string) => void;
}) {
  const [analysis, setAnalysis] = createSignal<Analysis>();
  const [recording, setRecording] = createSignal("");
  const [editions, setEditions] = createSignal<Edition[]>([]);
  const [next, setNext] = createSignal<number | null>(null);
  const [release, setRelease] = createSignal("");
  const [positions, setPositions] = createSignal<Position[]>([]);
  const [position, setPosition] = createSignal("");
  const [message, setMessage] = createSignal("");
  const [staleReference, setStaleReference] = createSignal<string>();
  const fileChanged = () => t("Le fichier a changé. Relancez l’identification sonore.");
  const clearEdition = () => {
    setRelease("");
    setPositions([]);
    setPosition("");
  };
  const reset = () => {
    setAnalysis(undefined);
    setRecording("");
    setEditions([]);
    setNext(null);
    clearEdition();
    setMessage("");
    setStaleReference(undefined);
  };
  createEffect(() => {
    options.scope();
    reset();
  });
  const admitAnalysis = () => {
    const held = analysis();
    if (
      !held ||
      !options
        .rows()
        .some(
          (r) =>
            r.reference === held.reference && r.snapshot.revision === held.revision && !r.readOnly,
        )
    )
      throw Error(fileChanged());
    return held;
  };
  const editionPage = (id: string, offset: number) =>
    options.run(async (scope, current) => {
      const held = admitAnalysis();
      if (!held.matches.some((match) => match.id === id)) return;
      if (!offset) {
        setRecording(id);
        setEditions([]);
        setNext(null);
        clearEdition();
        setMessage("");
      }
      const response = await options.request(
        "/api/admin/v1/file-tags/identify",
        { operation: "editions", recording_id: id, offset },
        scope,
      );
      if (!current()) return;
      admitAnalysis();
      const page = parseEditions(response, id, offset);
      const previous = offset ? editions() : [];
      if (page.items.some((row) => previous.some((old) => old.id === row.id)))
        throw Error(t("La liste des éditions a changé. Relancez la recherche."));
      setEditions([...previous, ...page.items]);
      setNext(page.next_offset);
      setMessage(
        page.items.length ? "" : t("Aucune édition disponible pour cette correspondance."),
      );
    });
  return {
    analysis,
    resultReference: () => analysis()?.reference ?? staleReference(),
    recording,
    editions,
    next,
    release,
    positions,
    position,
    message,
    refresh(reference: string, revision: string | null) {
      const held = analysis();
      if (held?.reference !== reference || held.revision === revision) return;
      reset();
      setStaleReference(reference);
      setMessage(fileChanged());
    },
    reset() {
      if (options.writable()) reset();
    },
    async analyze(reference: string) {
      return options.run(async (scope, current) => {
        const row = options
          .rows()
          .find(
            (r) => r.reference === reference && /^(track|video):/.test(r.reference) && !r.readOnly,
          );
        if (!row) throw Error(t("Sélectionnez un fichier à identifier."));
        if (options.supported && !(await options.supported(scope)))
          throw Error(t("Mettez à jour Aède pour utiliser l’identification sonore."));
        if (!current()) return;
        reset();
        const raw = await options.request(
          "/api/admin/v1/file-tags/identify",
          { operation: "analyze", reference },
          scope,
        );
        if (!current()) return;
        const response = raw as {
          identification?: { reference?: unknown; revision?: unknown; matches?: unknown };
        };
        const data = response?.identification;
        const originals = readTagRows(raw, [reference], scope.source);
        const actual = originals.rows[0];
        if (
          !data ||
          typeof data.reference !== "string" ||
          qualifyTagReference(data.reference, scope.source) !== reference ||
          !actual ||
          originals.missing ||
          originals.errors.length ||
          actual.readOnly ||
          actual.snapshot.revision !== data.revision ||
          typeof data.revision !== "string"
        )
          throw Error(t("Réponse d’identification invalide."));
        const matches = parseMatches(data.matches);
        options.adopt(actual);
        setAnalysis({ reference, revision: data.revision, matches });
        setMessage(
          matches.length
            ? ""
            : t("Aucune correspondance sonore trouvée. Les tags restent inchangés."),
        );
      });
    },
    async chooseRecording(id: string) {
      if (options.writable()) return editionPage(id, 0);
    },
    moreEditions() {
      const offset = next();
      if (offset !== null) return editionPage(recording(), offset);
    },
    async chooseEdition(id: string) {
      if (!options.writable() || !editions().some((e) => e.id === id)) return;
      return options.run(async (scope, current) => {
        admitAnalysis();
        clearEdition();
        setMessage("");
        const raw = await options.request(
          "/api/admin/v1/file-tags/musicbrainz",
          { release_id: id },
          scope,
        );
        if (!current()) return;
        admitAnalysis();
        const rows = parsePositions(raw, id).filter((p) => p.recording_id === recording());
        setRelease(id);
        setPositions(rows);
        setPosition(rows.length === 1 ? `${rows[0]!.disc}:${rows[0]!.track}` : "");
        if (!rows.length)
          setMessage(
            t(
              "Cette édition ne contient pas l’enregistrement choisi. Choisissez une autre édition.",
            ),
          );
      });
    },
    choosePosition(value: string) {
      if (options.writable() && positions().some((p) => `${p.disc}:${p.track}` === value))
        setPosition(value);
    },
    propose() {
      if (!options.writable()) return;
      const held = admitAnalysis(),
        row = positions().find((p) => `${p.disc}:${p.track}` === position());
      if (!row || !release() || row.recording_id !== recording()) return;
      const file = options.rows().find((r) => r.reference === held.reference)!;
      const fields = { ...row.fields };
      for (const [suffix, value] of [
        ["musicbrainztrackid", recording()],
        ["musicbrainzalbumid", release()],
        ["musicbrainzreleasetrackid", row.release_track_id],
      ] as const) {
        const key = file.snapshot.available.find((k) =>
          k
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "")
            .endsWith(suffix),
        );
        if (key && value) fields[key] = [value];
      }
      options.stage(held.reference, fields, held.revision);
      setMessage(
        t(
          "Tags proposés dans le tableau. Vérifiez les différences avant d’écrire dans le fichier.",
        ),
      );
    },
  };
}
