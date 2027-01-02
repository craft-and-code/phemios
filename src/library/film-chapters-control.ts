import { createEffect, createSignal, on, onCleanup, type Accessor } from "solid-js";
import { t } from "../i18n";
import { createDiagnosticRead } from "./diagnostic-read";
import { readFilms, splitFilm, type Film } from "./film-chapters";
import type { AccountSession } from "./server";

/** Saves a film's choice and starts the scan that applies it. */
export function createFilmChapters(options: {
  scope: Accessor<{ reference: string; owner: AccountSession } | undefined>;
  scan: (reference: string) => Promise<unknown>;
}) {
  const { scope } = options;
  const [busy, setBusy] = createSignal(false);
  const [result, setResult] = createSignal({ message: "", failed: false });
  let alive = true;
  onCleanup(() => (alive = false));
  const reason = (failure: unknown) =>
    failure instanceof Error ? failure.message : String(failure);
  const clear = () => setResult({ message: "", failed: false });
  createEffect(
    on(scope, () => {
      setBusy(false);
      clear();
    }),
  );
  const read = createDiagnosticRead(
    () => scope() ?? false,
    (held, admission) => readFilms(held.reference, held.owner, admission.current),
  );
  const films = () => read.current() ?? [];

  /** A rating or note can be newer than the page, so its facts are read again before a change. */
  async function check(film: Film): Promise<Film | undefined> {
    const held = scope();
    if (!held || busy()) return;
    const current = () => alive && scope() === held;
    setBusy(true);
    clear();
    try {
      const fresh = await readFilms(held.reference, held.owner, current);
      if (!current()) return;
      read.acceptWrite(held, fresh);
      return fresh.find((row) => row.reference === film.reference);
    } catch (failure) {
      if (current()) setResult({ message: reason(failure), failed: true });
    } finally {
      if (current()) setBusy(false);
    }
  }

  async function split(film: Film, wanted: boolean) {
    const held = scope();
    if (!held || busy()) return;
    const current = () => alive && scope() === held;
    setBusy(true);
    clear();
    let saved = false;
    try {
      saved = await splitFilm(film, wanted, held.owner);
      if (!current()) return;
      // The scan holds Aède's stores, so the confirmed choice is shown without reading it back.
      read.acceptWrite(
        held,
        films().map((row) => (row.reference === film.reference ? { ...row, split: wanted } : row)),
      );
      if (saved) await options.scan(held.reference);
      if (!current()) return;
      setResult({
        message: t("Choix enregistré. Après le scan, retrouvez ce film dans la bibliothèque."),
        failed: false,
      });
    } catch (failure) {
      if (!current()) return;
      setResult({
        message: saved
          ? t("Choix enregistré, mais le scan n’a pas démarré : {0}", reason(failure))
          : reason(failure),
        failed: true,
      });
    } finally {
      if (current()) setBusy(false);
    }
  }
  return { films, busy, result, clear, error: read.error, check, split };
}
