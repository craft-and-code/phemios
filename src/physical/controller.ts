import { t } from "../i18n";
import { createSignal, createMemo, onCleanup } from "solid-js";
import {
  newPhysicalId,
  newPhysicalItem,
  parsePhysicalPage,
  parsePhysicalRecord,
  type PhysicalRecord,
  type PhysicalItem,
  type Candidate,
  type Photo,
  type PriceObservation,
  type Loan,
} from "./model";
export type PhysicalApi = (
  path: string,
  query?: Record<string, string>,
  method?: string,
  body?: unknown,
) => Promise<unknown>;
/** One captured account owns the controller; read cancellation cannot pretend to cancel a committed write. */
export function createPhysicalCollection(api: PhysicalApi, canWrite = true) {
  const [page, setPage] = createSignal<ReturnType<typeof parsePhysicalPage>>(),
    [selected, setSelected] = createSignal<PhysicalRecord>(),
    [loading, setLoading] = createSignal(false),
    [writing, setWriting] = createSignal(false),
    [error, setError] = createSignal(""),
    [candidates, setCandidates] = createSignal<Candidate[]>([]),
    [price, setPrice] = createSignal<PriceObservation>();
  const [draftDirty, setDraftDirty] = createSignal(false),
    [identifiedBarcode, setIdentifiedBarcode] = createSignal(""),
    [identificationDone, setIdentificationDone] = createSignal(false);
  const busy = createMemo(() => loading() || writing());
  let alive = true,
    readTicket = 0,
    query: Record<string, string> = { limit: "50", offset: "0" };
  onCleanup(() => {
    alive = false;
    readTicket++;
  });
  const fail = (failure: unknown) => {
    if (alive) setError(t(failure instanceof Error ? failure.message : String(failure)));
  };
  function cancelRead() {
    if (writing()) return;
    readTicket++;
    setLoading(false);
  }
  async function load(filters?: Record<string, string>) {
    if (filters) query = { ...query, ...filters };
    const ticket = ++readTicket;
    setLoading(true);
    setError("");
    try {
      const value = await api("/api/me/v1/physical-items", query);
      if (alive && ticket === readTicket) setPage(parsePhysicalPage(value));
    } catch (e) {
      if (ticket === readTicket) fail(e);
    } finally {
      if (alive && ticket === readTicket) setLoading(false);
    }
  }
  async function change(body: unknown, path = "/api/me/v1/physical-items") {
    if (!alive || busy() || !canWrite) return;
    const revision = (body as { expected?: number }).expected;
    if (revision === 0 && (body as { action?: string }).action !== "save") return;
    setWriting(true);
    setError("");
    try {
      const value = (await api(path, {}, "POST", body)) as { item: unknown };
      if (!alive) return;
      const row = value.item === null ? undefined : parsePhysicalRecord(value.item);
      setSelected(row);
      await load();
      return row;
    } catch (e) {
      fail(e);
    } finally {
      if (alive) setWriting(false);
    }
  }
  function add(barcode = "", defaults: Partial<PhysicalItem> = {}) {
    if (writing() || draftDirty()) return;
    cancelRead();
    setPrice();
    setCandidates([]);
    setIdentificationDone(false);
    const now = Math.floor(Date.now() / 1000);
    setSelected({
      id: newPhysicalId(),
      owner: "",
      revision: 0,
      created_at: now,
      updated_at: now,
      item: { ...newPhysicalItem(), barcode, ...defaults },
      loans: [],
      photos: [],
    });
  }
  async function open(row: PhysicalRecord) {
    if (writing() || draftDirty()) return;
    const ticket = ++readTicket;
    setLoading(true);
    setError("");
    setPrice();
    setCandidates([]);
    setIdentificationDone(false);
    try {
      const value = (await api("/api/me/v1/physical-items", { id: row.id })) as { item: unknown };
      if (alive && ticket === readTicket) setSelected(parsePhysicalRecord(value.item));
    } catch (e) {
      if (ticket === readTicket) fail(e);
    } finally {
      if (alive && ticket === readTicket) setLoading(false);
    }
  }
  async function identify(barcode: string) {
    if (busy()) return;
    setIdentifiedBarcode(barcode);
    const ticket = ++readTicket;
    setLoading(true);
    setError("");
    setCandidates([]);
    setIdentificationDone(false);
    try {
      const value = (await api("/api/me/v1/physical-identify", {}, "POST", { barcode })) as {
        candidates: Candidate[];
      };
      if (alive && ticket === readTicket) {
        if (
          !Array.isArray(value.candidates) ||
          value.candidates.length > 25 ||
          value.candidates.some(
            (r) =>
              !r ||
              !/^https:\/\/musicbrainz\.org\/release\/[0-9a-f-]{36}$/.test(r.source) ||
              typeof r.title !== "string" ||
              typeof r.artist !== "string" ||
              !Array.isArray(r.formats),
          )
        )
          throw Error("Identification physique invalide.");
        setCandidates(value.candidates);
        setIdentificationDone(true);
      }
    } catch (e) {
      if (ticket === readTicket) fail(e);
    } finally {
      if (alive && ticket === readTicket) setLoading(false);
    }
  }
  async function consultPrice() {
    const row = selected();
    if (!row || row.revision === 0 || busy()) return;
    const ticket = ++readTicket;
    setLoading(true);
    setError("");
    setPrice();
    try {
      const value = (await api("/api/me/v1/physical-price", {}, "POST", {
        id: row.id,
        currency: row.item.estimated?.currency ?? "EUR",
      })) as PriceObservation;
      if (alive && ticket === readTicket) {
        if (
          value.kind !== "lowest_asking_price" ||
          !Number.isSafeInteger(value.fetched_at) ||
          !Number.isSafeInteger(value.expires_at) ||
          value.expires_at - value.fetched_at > 18000 ||
          value.expires_at <= value.fetched_at ||
          !/^https:\/\/www\.discogs\.com\/sell\/release\/\d+$/.test(value.source) ||
          (value.lowest_price !== null &&
            (!value.lowest_price ||
              !/^[A-Z]{3}$/.test(value.lowest_price.currency) ||
              !Number.isFinite(value.lowest_price.value) ||
              value.lowest_price.value < 0)) ||
          (value.num_for_sale !== null &&
            (!Number.isSafeInteger(value.num_for_sale) || value.num_for_sale < 0))
        )
          throw Error("Observation de prix invalide.");
        setPrice(value);
      }
    } catch (e) {
      if (ticket === readTicket) fail(e);
    } finally {
      if (alive && ticket === readTicket) setLoading(false);
    }
  }
  return {
    page,
    draftDirty,
    setDraftDirty,
    identifiedBarcode,
    identificationDone,
    selected,
    busy,
    writing,
    error,
    candidates,
    price,
    canWrite,
    load,
    open,
    add,
    cancelRead,
    close: () => {
      if (writing()) return;
      cancelRead();
      setSelected();
      setPrice();
      setCandidates([]);
      setIdentificationDone(false);
    },
    clearError: () => setError(""),
    fail,
    identify,
    consultPrice,
    save: (row: PhysicalRecord, item: PhysicalItem) =>
      change({ action: "save", id: row.id, expected: row.revision, item }),
    remove: (row: PhysicalRecord) =>
      change({ action: "delete", id: row.id, expected: row.revision }),
    lend: (row: PhysicalRecord, loan: Loan) =>
      change({ action: "lend", id: row.id, expected: row.revision, loan }),
    giveBack: (row: PhysicalRecord, date: string) =>
      change({ action: "return", id: row.id, expected: row.revision, date }),
    upload: (row: PhysicalRecord, photo: Photo, hex: string) =>
      change({ action: "photo", id: row.id, expected: row.revision, photo, hex }),
    acquireCover: (row: PhysicalRecord) =>
      change({ id: row.id, expected: row.revision }, "/api/me/v1/physical-cover"),
    primaryPhoto: (row: PhysicalRecord, photo: string) =>
      change({ action: "primary_photo", id: row.id, expected: row.revision, photo }),
    removePhoto: (row: PhysicalRecord, photo: string) =>
      change({ action: "remove_photo", id: row.id, expected: row.revision, photo }),
    api,
  };
}
export type PhysicalCollectionModel = ReturnType<typeof createPhysicalCollection>;
