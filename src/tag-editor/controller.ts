import { createTagIdentification } from "./identification";
import { decodeTagPicture, parseTagPictures, type TagPicture } from "./pictures";
import { afterAedeReadContention } from "../library/aede-read-contention";
import { readTagRows, qualifyTagReference as qualify } from "./read";
import { t } from "../i18n";
import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { referenceSource, type SourceId } from "../library/sources";
import type { AccountSession } from "../library/server";
import {
  changes,
  columns,
  different,
  fieldChanged,
  snapshot,
  type Fields,
  type Snapshot,
  type TagRow,
} from "./model";
export interface TagEditorScope {
  source: SourceId;
  owner: AccountSession | undefined;
}
/** A reviewed file-revision-bound draft, never an implicit file write. */
export interface Change {
  reference: string;
  revision: string;
  fields: Fields;
}
type Scope = TagEditorScope;
const root = "/api/admin/v1/file-tags";

function manualChanges(row: TagRow) {
  const fields = changes(row);
  for (const field of row.acoustic?.fields ?? []) delete fields[field];
  return fields;
}

function manualDraft(row: TagRow, draft: Fields): TagRow {
  const acoustic = row.acoustic;
  const fields = acoustic?.fields.filter((key) => !different(row.draft[key], draft[key]));
  return {
    ...row,
    draft,
    acoustic: acoustic && fields?.length ? { ...acoustic, fields } : undefined,
  };
}

/** An application-owned, account-scoped draft. Only a captured human review can publish files. */
export function createTagEditor(options: {
  scope: () => Scope;
  request: (path: string, body: unknown, scope: Scope) => Promise<unknown>;
  rescan?: (scope: Scope) => Promise<unknown>;
  cached?: (scope: Scope) => Promise<boolean>;
  identify?: (scope: Scope) => Promise<boolean>;
  pictures?: (scope: Scope) => Promise<boolean>;
}) {
  const scope = createMemo(options.scope),
    [rows, setRows] = createSignal<TagRow[]>([]),
    [includeExcluded, setIncludeExcluded] = createSignal(true),
    [selected, setSelected] = createSignal<string[]>([]),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [notice, setNotice] = createSignal(""),
    [reportedApproval, setApproval] = createSignal(false),
    [review, setReview] = createSignal<Change[]>();
  let serial = 0,
    alive = true;
  createEffect(() => {
    scope();
    serial++;
    setRows([]);
    setSelected([]);
    setIncludeExcluded(true);
    setBusy(false);
    setError("");
    setNotice("");
    setApproval(false);
    setReview(undefined);
  });
  onCleanup(() => {
    alive = false;
    serial++;
  });
  const allowed = () => scope().owner?.account.role === "admin";
  const approval = () => allowed() && (scope().owner?.account.id !== "local" || reportedApproval());
  const writable = () => allowed() && !busy() && !review();
  function admit() {
    if (!allowed()) throw Error(t("Droits administrateur nécessaires."));
    if (busy() || review()) throw Error(t("Terminez l’opération ou la validation en cours."));
  }
  async function run<T>(work: (held: Scope, current: () => boolean) => Promise<T>) {
    admit();
    const held = scope(),
      ticket = ++serial;
    const current = () => alive && held === scope() && ticket === serial;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      return await work(held, current);
    } catch (e) {
      if (current()) setError(e instanceof Error ? e.message : String(e));
      throw e;
    } finally {
      if (current()) setBusy(false);
    }
  }
  type Edit = { reference: string; field: string; values: string[] };
  function admitEdits(edits: readonly Edit[]) {
    admit();
    for (const edit of edits) {
      const row = rows().find((r) => r.reference === edit.reference);
      if (
        !row ||
        !!row.readOnly ||
        ![
          ...columns.map((c) => c[0]),
          ...row.snapshot.available,
          ...Object.keys(row.snapshot.fields),
        ].includes(edit.field) ||
        edit.values.length > 32 ||
        edit.values.some((v) => typeof v !== "string" || v.length > 16384 || v.includes("\0"))
      )
        throw Error(t("Piste ou champ de tags invalide."));
    }
  }
  function stage(edits: readonly Edit[]) {
    admitEdits(edits);
    applyEdits(edits);
  }
  function applyEdits(edits: readonly Edit[]) {
    setRows((previous) =>
      previous.map((row) => {
        const values = edits.filter((e) => e.reference === row.reference);
        if (!values.length) return row;
        const draft = {
          ...row.draft,
          ...Object.fromEntries(values.map((e) => [e.field, [...e.values]])),
        };
        const updated = manualDraft(row, draft);
        if (row.snapshot.revision === null)
          updated.touched = [...new Set([...(row.touched ?? []), ...values.map((e) => e.field)])];
        return updated;
      }),
    );
  }
  function edit(edits: readonly { reference: string; field: string; values: string[] }[]) {
    try {
      const editable = edits.filter(
        (edit) => !rows().find((row) => row.reference === edit.reference)?.readOnly,
      );
      if (edits.length && !editable.length)
        throw Error(t("Les fichiers sélectionnés ne permettent pas la modification des tags."));
      stage(editable);
      setError("");
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      return false;
    }
  }
  async function verifyRows(references: readonly string[], held: Scope, current: () => boolean) {
    const response = await options.request(`${root}/read`, { references }, held);
    if (!current()) return false;
    const result = readTagRows(response, references, held.source);
    const originals = new Map(result.rows.map((row) => [row.reference, row]));
    for (const actual of result.rows)
      identification.refresh(actual.reference, actual.readOnly ? null : actual.snapshot.revision);
    if (
      rows().some(
        (row) =>
          row.acoustic &&
          originals.has(row.reference) &&
          originals.get(row.reference)!.snapshot.revision !== row.acoustic.revision,
      )
    )
      throw Error(
        t(
          "Le fichier a changé depuis son identification sonore. Relancez l’analyse avant validation.",
        ),
      );
    let refreshed = 0;
    setRows((old) =>
      old.map((row) => {
        const actual = originals.get(row.reference);
        if (!actual) return row;
        if (
          Object.keys({ ...row.snapshot.fields, ...actual.snapshot.fields }).some((key) =>
            different(row.snapshot.fields[key], actual.snapshot.fields[key]),
          )
        )
          refreshed++;
        return {
          ...actual,
          acoustic: row.acoustic,
          draft: { ...actual.snapshot.fields, ...changes(row) },
        };
      }),
    );
    setApproval(result.approval);
    if (refreshed)
      setNotice(
        t(
          "{0} fichier(s) actualisé(s) depuis les originaux. Vérifiez les différences avant d’enregistrer.",
          refreshed,
        ),
      );
    if (result.errors.length || result.missing || result.rows.some((row) => row.readOnly))
      throw Error(
        result.errors.join("\n") ||
          t(
            "Certains fichiers ne peuvent pas être vérifiés ou modifiés. Les brouillons sont conservés.",
          ),
      );
    return true;
  }
  const pending = () =>
    rows().flatMap((row) => {
      const fields = changes(row);
      return Object.keys(fields).length
        ? [{ reference: row.reference, revision: row.snapshot.revision, fields }]
        : [];
    });
  const identification = createTagIdentification({
    scope,
    rows,
    writable,
    run,
    request: options.request,
    ...(options.identify ? { supported: options.identify } : {}),
    adopt(actual) {
      setRows((old) =>
        old.map((row) => {
          if (row.reference !== actual.reference) return row;
          const acoustic =
            row.acoustic?.revision === actual.snapshot.revision ? row.acoustic : undefined;
          return {
            ...actual,
            acoustic,
            draft: { ...actual.snapshot.fields, ...(acoustic ? changes(row) : manualChanges(row)) },
          };
        }),
      );
    },
    stage(reference, fields, revision) {
      const current = rows().find((r) => r.reference === reference);
      if (!current || current.snapshot.revision !== revision)
        throw Error(t("Le fichier a changé. Relancez l’identification sonore."));
      admitEdits(Object.entries(fields).map(([field, values]) => ({ reference, field, values })));
      const prior = manualChanges(current);
      const draft = {
        ...current.snapshot.fields,
        ...prior,
        ...Object.fromEntries(Object.entries(fields).map(([key, values]) => [key, [...values]])),
      };
      const proposed = Object.keys(fields).filter(
        (key) =>
          different(prior[key] ?? current.snapshot.fields[key], draft[key]) &&
          different(current.snapshot.fields[key], draft[key]),
      );
      setRows((old) =>
        old.map((row) =>
          row === current
            ? {
                ...row,
                draft,
                acoustic: proposed.length ? { revision, fields: proposed } : undefined,
              }
            : row,
        ),
      );
    },
  });
  const pictures = options.pictures && {
    async inventory(references: readonly string[], current: () => boolean) {
      const held = scope();
      const admitted = () => alive && scope() === held && current();
      const supported = await afterAedeReadContention(() => options.pictures!(held), admitted);
      if (!admitted()) return;
      if (!supported)
        throw Error(t("Mettez à jour puis redémarrez Aède pour voir les images intégrées."));
      const result = await afterAedeReadContention(
        () => options.request(`${root}/pictures`, { references }, held),
        admitted,
      );
      if (admitted()) return parseTagPictures(result, references);
    },
    async preview(picture: TagPicture, current: () => boolean) {
      const held = scope();
      const admitted = () => alive && scope() === held && current();
      const { id, role, reference } = picture;
      const result = await afterAedeReadContention(
        () => options.request(`${root}/pictures`, { id, role, reference }, held),
        admitted,
      );
      if (admitted()) return { picture, blob: decodeTagPicture(result, picture) };
    },
  };
  return {
    rows,
    identification,
    pictures,
    identity: scope,
    includeExcluded,
    includeExclusions(value: boolean) {
      if (writable()) setIncludeExcluded(value);
    },
    selected,
    busy,
    error,
    notice,
    approval,
    review,
    allowed,
    writable,
    pending,
    async add(references: readonly string[]) {
      return run(async (held, current) => {
        if (
          !references.length ||
          references.length > 256 ||
          references.some(
            (ref) => referenceSource(ref) !== held.source || !/^(track|video):/.test(ref),
          )
        )
          throw Error(t("Choisissez des pistes de la bibliothèque administrée."));
        const refs = [...new Set(references)].filter(
          (ref) => !rows().some((row) => row.reference === ref),
        );
        if (!refs.length) return 0;
        if (rows().length + refs.length > 256)
          throw Error(t("La sélection est limitée à 256 fichiers."));
        const cached = options.cached ? await options.cached(held) : false;
        if (!current()) return 0;
        const response = await options.request(
          `${root}/read`,
          { references: refs, ...(cached ? { cached: true } : {}) },
          held,
        );
        if (!current()) return 0;
        const result = readTagRows(response, refs, held.source, cached);
        setRows((old) => [...old, ...result.rows]);
        setSelected((old) => [...new Set([...old, ...result.rows.map((row) => row.reference)])]);
        setApproval(result.approval);
        setError(result.errors.join("\n"));
        const added = result.rows;
        return added.length;
      });
    },
    stage,
    edit,
    change(reference: string, field: string, values: string[]) {
      return edit([{ reference, field, values }]);
    },
    batch(field: string, values: string[]) {
      if (field === "title") throw Error(t("Le titre est propre à chaque piste."));
      return edit(selected().map((reference) => ({ reference, field, values })));
    },
    selectRows(references: readonly string[]) {
      if (!writable()) return;
      setSelected(
        [...new Set(references)].filter((ref) => rows().some((row) => row.reference === ref)),
      );
    },
    reorder(references: readonly string[]) {
      if (
        !writable() ||
        references.length !== rows().length ||
        new Set(references).size !== references.length
      )
        return;
      const byReference = new Map(rows().map((row) => [row.reference, row]));
      if (references.some((ref) => !byReference.has(ref))) return;
      setRows(references.map((ref) => byReference.get(ref)!));
    },
    toggle(ref: string) {
      if (!writable()) return;
      setSelected((old) => (old.includes(ref) ? old.filter((v) => v !== ref) : [...old, ref]));
    },
    select(mode: "all" | "none" | "invert") {
      if (!writable()) return;
      setSelected(
        mode === "none"
          ? []
          : rows()
              .filter((r) => mode === "all" || !selected().includes(r.reference))
              .map((r) => r.reference),
      );
    },
    move(reference: string, before?: string) {
      if (!writable() || reference === before) return;
      setRows((old) => {
        const row = old.find((r) => r.reference === reference);
        if (!row) return old;
        const rest = old.filter((r) => r !== row);
        const at = before ? rest.findIndex((r) => r.reference === before) : rest.length;
        if (at < 0) return old;
        return [...rest.slice(0, at), row, ...rest.slice(at)];
      });
    },
    number(first = 1, order = rows().map((row) => row.reference)) {
      if (!Number.isSafeInteger(first) || first < 1 || first + selected().length > 65536)
        throw Error(t("Premier numéro invalide."));
      const chosen = order.flatMap((reference) =>
        rows().filter(
          (r) => r.reference === reference && selected().includes(reference) && !r.readOnly,
        ),
      );
      stage(
        chosen.map((r, i) => ({
          reference: r.reference,
          field: "track",
          values: [`${first + i}/${first + chosen.length - 1}`],
        })),
      );
    },
    discard(references = rows().map((r) => r.reference)) {
      admit();
      setRows((old) =>
        old.map((row) =>
          references.includes(row.reference)
            ? {
                ...row,
                draft: { ...row.snapshot.fields },
                acoustic: undefined,
                touched: [],
              }
            : row,
        ),
      );
    },
    restore(reference: string, field: string) {
      if (!writable()) return;
      setRows((previous) =>
        previous.map((row) => {
          if (row.reference !== reference) return row;
          return {
            ...manualDraft(row, { ...row.draft, [field]: row.snapshot.fields[field] ?? [] }),
            touched: row.touched?.filter((key) => key !== field) ?? [],
          };
        }),
      );
    },
    removeSelected(references: readonly string[] = selected()) {
      admit();
      const removed = new Set(references);
      for (const reference of removed) identification.refresh(reference, null);
      setRows((old) => old.filter((row) => !removed.has(row.reference)));
      setSelected((old) => old.filter((reference) => !removed.has(reference)));
    },
    async musicbrainz(id: string) {
      return run(async (held, current) => {
        const release = id
          .trim()
          .replace(/^https:\/\/musicbrainz\.org\/release\//, "")
          .replace(/\/$/, "");
        if (!/^[0-9a-f-]{36}$/i.test(release))
          throw Error(t("Indiquez l’ID ou l’URL de l’édition MusicBrainz."));
        const result = (await options.request(
          `${root}/musicbrainz`,
          { release_id: release },
          held,
        )) as { source: string; items: { track: number; disc: number; fields: Fields }[] };
        if (!current()) return;
        const chosen = rows().filter((r) => selected().includes(r.reference) && !r.readOnly);
        if (!chosen.length) throw Error(t("Sélectionnez les pistes à identifier."));
        const updates: { reference: string; field: string; values: string[] }[] = [];
        for (const row of chosen) {
          const number = Number(row.draft.track?.[0]?.split("/")[0]);
          const disc = Number(row.draft.disc?.[0]?.split("/")[0] ?? 1);
          const matches = result.items.filter(
            (item) => item.track === number && item.disc === disc,
          );
          if (matches.length !== 1)
            throw Error(
              t("Numérotez les pistes et vérifiez les disques avant d’associer cette édition."),
            );
          for (const [field, values] of Object.entries(matches[0]!.fields))
            if (columns.some((c) => c[0] === field))
              updates.push({ reference: row.reference, field, values });
        }
        applyEdits(updates);
        setNotice(t("Propositions MusicBrainz à vérifier : {0}", result.source));
      });
    },
    async verify() {
      const refs = selected();
      if (!refs.length) return;
      return run((held, current) => verifyRows(refs, held, current));
    },
    async beginReview() {
      const refs = pending().map((change) => change.reference);
      if (!refs.length) return;
      return run(async (held, current) => {
        if (!(await verifyRows(refs, held, current)) || !current()) return;
        const value = pending().map((change) => {
          if (typeof change.revision !== "string")
            throw Error(t("Vérifiez les fichiers avant d’enregistrer."));
          return { ...change, revision: change.revision };
        });
        if (value.length) setReview(structuredClone(value));
      });
    },
    cancelReview() {
      if (!busy()) setReview(undefined);
    },
    async confirm(password: string) {
      const held = scope(),
        captured = review();
      if (!allowed() || busy() || !captured?.length) return;
      if (approval() && !password) {
        setError(t("Saisissez le mot de passe de l’administrateur principal."));
        return;
      }
      const ticket = ++serial,
        current = () => alive && scope() === held && serial === ticket;
      setBusy(true);
      setError("");
      try {
        const result = (await options.request(
          `${root}/write`,
          {
            confirmed: true,
            changes: captured,
            ...(approval() ? { approval_password: password } : {}),
          },
          held,
        )) as { items: { reference: string; snapshot: Snapshot }[]; error?: string };
        if (!current()) return;
        const updated = new Map(
          result.items.map((row) => [qualify(row.reference, held.source), snapshot(row.snapshot)]),
        );
        for (const [reference, original] of updated)
          identification.refresh(reference, original.revision);
        setRows((old) =>
          old.map((row) => {
            const original = updated.get(row.reference);
            return original
              ? {
                  ...row,
                  snapshot: original,
                  acoustic: undefined,
                  draft: { ...original.fields },
                }
              : row;
          }),
        );
        setReview(undefined);
        setNotice(
          t("{0} fichier(s) enregistré(s). Les originaux sont sauvegardés par Aède.", updated.size),
        );
        setError(result.error ?? "");
        if (updated.size && options.rescan) await options.rescan(held);
      } catch (e) {
        if (current()) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (current()) setBusy(false);
      }
    },
    changed: fieldChanged,
  };
}
