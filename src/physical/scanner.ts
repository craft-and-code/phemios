import { createSignal, onCleanup } from "solid-js";
import { t } from "../i18n";
import { validBarcode, type Candidate } from "./model";
import type { PhysicalCollectionModel } from "./controller";
/** Scans are queued as occurrences, so consecutive identical barcodes can represent different copies. */
export function createPhysicalScanner(model: PhysicalCollectionModel) {
  const [code, setCode] = createSignal(""),
    [entries, setEntries] = createSignal<{ id: number; code: string; existing?: number }[]>([]),
    [active, setActive] = createSignal<number>(),
    [activeCopy, setActiveCopy] = createSignal<string>(),
    [message, setMessage] = createSignal(""),
    [focus, setFocus] = createSignal(0);
  let serial = 0,
    alive = true,
    ticket = 0;
  onCleanup(() => {
    alive = false;
    ticket++;
  });
  const current = () => (model.selected()?.id === activeCopy() ? active() : undefined);
  async function review(entry: { id: number; code: string }) {
    if (model.draftDirty() || model.writing()) {
      setMessage(t("Enregistrez ou fermez la fiche actuelle avant de traiter un autre scan."));
      return;
    }
    model.close();
    const held = ++ticket;
    model.add(entry.code);
    setActiveCopy(model.selected()?.id);
    setActive(entry.id);
    setMessage(
      validBarcode(entry.code)
        ? ""
        : t("Code non reconnu comme EAN/UPC : vous pouvez créer une fiche manuelle."),
    );
    // A submitted scan is an explicit lookup; counting owned copies must not delay identification.
    const identification = validBarcode(entry.code)
      ? model.identify(entry.code)
      : Promise.resolve();
    try {
      const page = (await model.api("/api/me/v1/physical-items", {
        barcode: entry.code,
        limit: "1",
      })) as { total: number };
      if (!alive || held !== ticket) return;
      if (!Number.isSafeInteger(page.total) || page.total < 0)
        throw Error(t("Collection physique Aède invalide."));
      setEntries((rows) =>
        rows.map((row) => (row.id === entry.id ? { ...row, existing: page.total } : row)),
      );
    } catch (e) {
      if (alive && held === ticket) model.fail(e);
    }
    await identification;
  }
  function scan() {
    const value = code().trim();
    if (!value) return;
    if (entries().length >= 200) {
      setMessage(
        t("La file contient déjà 200 scans. Traitez les scans en attente avant de continuer."),
      );
      return;
    }
    const entry = { id: ++serial, code: value };
    setEntries((rows) => [...rows, entry]);
    setCode("");
    const selected = model.selected();
    const blank =
      selected?.revision === 0 &&
      !selected.item.title &&
      !selected.item.artist &&
      !selected.item.barcode &&
      !model.draftDirty();
    if (!selected || blank) void review(entry);
    else setMessage(t("Scan conservé dans la file d’attente."));
    setFocus((v) => v + 1);
  }
  function saved(next: boolean) {
    const id = current();
    if (id !== undefined) setEntries((rows) => rows.filter((row) => row.id !== id));
    setActive();
    setActiveCopy();
    if (next) {
      model.close();
      const first = entries()[0];
      if (first) void review(first);
      else setMessage(t("Tous les scans ont été traités."));
    }
    setFocus((v) => v + 1);
  }
  function accept(row: Candidate) {
    if (model.draftDirty() || model.writing()) return;
    const queued = current();
    const detected = row.formats.join(" ").toLowerCase();
    model.add(model.identifiedBarcode(), {
      title: row.title,
      artist: row.artist,
      label: row.label ?? "",
      catalogue_number: row.catalogue_number ?? "",
      country: row.country ?? "",
      year: row.date && /^\d{4}/.test(row.date) ? Number(row.date.slice(0, 4)) : null,
      musicbrainz: row.id,
      format: detected.includes("vinyl")
        ? "vinyl"
        : detected.includes("cassette")
          ? "cassette"
          : detected.includes("cd")
            ? "cd"
            : "other",
      details: { source: row.source },
    });
    if (
      queued !== undefined &&
      entries().some((entry) => entry.id === queued && entry.code === model.identifiedBarcode())
    )
      setActiveCopy(model.selected()?.id);
    else setActiveCopy();
    setCode("");
  }
  function remove(id: number) {
    if (model.writing() || (current() === id && model.draftDirty())) return;
    if (current() === id) {
      ticket++;
      model.close();
      setActive();
    }
    setEntries((rows) => rows.filter((row) => row.id !== id));
  }
  return {
    code,
    setCode,
    entries,
    active: current,
    message,
    focus,
    scan,
    review,
    saved,
    accept,
    remove,
  };
}
