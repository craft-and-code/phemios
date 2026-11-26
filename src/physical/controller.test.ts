import { createRoot } from "solid-js";
import { expect, it, vi } from "vitest";
import { createPhysicalCollection, type PhysicalApi } from "./controller";
import { newPhysicalItem, type PhysicalRecord } from "./model";
import { createPhysicalScanner } from "./scanner";
const row = (): PhysicalRecord => ({
  owner: "example",
  id: "1".repeat(64),
  revision: 1,
  created_at: 1,
  updated_at: 1,
  item: { ...newPhysicalItem(), title: "Example copy" },
  loans: [],
  photos: [],
});
const page = (title = "Example copy") => ({
  items: [{ ...row(), item: { ...row().item, title } }],
  total: 1,
  offset: 0,
  statistics: { copies: 1, roots: 1, loaned: 0, incomplete: 0, valued: 0, values: {} },
});
function deferred() {
  let resolve!: (value: unknown) => void;
  const promise = new Promise<unknown>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
it("retires cancelled, superseded and disposed reads", async () => {
  const first = deferred(),
    second = deferred();
  const api = vi
    .fn<PhysicalApi>()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  let dispose!: () => void;
  const m = createRoot((d) => {
    dispose = d;
    return createPhysicalCollection(api);
  });
  const a = m.load(),
    b = m.load();
  second.resolve(page("Current"));
  await b;
  first.resolve(page("Old"));
  await a;
  expect(m.page()?.items[0]?.item.title).toBe("Current");
  const late = deferred();
  api.mockReturnValueOnce(late.promise);
  const c = m.load();
  m.cancelRead();
  late.resolve(page("Cancelled"));
  await c;
  expect(m.page()?.items[0]?.item.title).toBe("Current");
  api.mockResolvedValueOnce(page("Disposed"));
  const d = m.load();
  dispose();
  await d;
  expect(m.page()?.items[0]?.item.title).toBe("Current");
});
it("keeps a pending write admitted once and does not let Stop pretend to cancel it", async () => {
  const pending = deferred();
  const api = vi.fn<PhysicalApi>().mockReturnValueOnce(pending.promise).mockResolvedValue(page());
  let dispose!: () => void;
  const m = createRoot((d) => {
    dispose = d;
    return createPhysicalCollection(api);
  });
  const save = m.save(row(), row().item);
  expect(m.writing()).toBe(true);
  m.cancelRead();
  await m.save(row(), row().item);
  expect(api).toHaveBeenCalledTimes(1);
  pending.resolve({ item: row() });
  await save;
  expect(m.selected()?.revision).toBe(1);
  expect(m.writing()).toBe(false);
  dispose();
});
it("does not replace an unsaved draft or mutate through a read-only account", async () => {
  const api = vi.fn<PhysicalApi>();
  let dispose!: () => void;
  const m = createRoot((d) => {
    dispose = d;
    return createPhysicalCollection(api);
  });
  m.add("036000291452");
  const id = m.selected()?.id;
  m.setDraftDirty(true);
  m.add();
  await m.open(row());
  expect(m.selected()?.id).toBe(id);
  expect(api).not.toHaveBeenCalled();
  dispose();
  const readonly = createRoot((d) => {
    dispose = d;
    return createPhysicalCollection(api, false);
  });
  await readonly.save(row(), row().item);
  expect(api).not.toHaveBeenCalled();
  dispose();
});
it("queues repeated HID scans as separate copies and proceeds after saving", async () => {
  let dispose!: () => void;
  const api = vi
    .fn<PhysicalApi>()
    .mockImplementation(async (path) =>
      path.endsWith("physical-identify") ? { candidates: [] } : { total: 2 },
    );
  const { m, s } = createRoot((d) => {
    dispose = d;
    const m = createPhysicalCollection(api);
    return { m, s: createPhysicalScanner(m) };
  });
  s.setCode("036000291452");
  s.scan();
  await Promise.resolve();
  expect(m.selected()?.item.barcode).toBe("036000291452");
  const first = m.selected()?.id;
  s.setCode("036000291452");
  s.scan();
  expect(s.entries()).toHaveLength(2);
  expect(m.selected()?.id).toBe(first);
  expect(s.entries()[0]?.existing).toBe(2);
  s.saved(true);
  await Promise.resolve();
  expect(s.entries()).toHaveLength(1);
  expect(m.selected()?.id).not.toBe(first);
  expect(m.selected()?.item.barcode).toBe("036000291452");
  dispose();
});
it("refuses provider errors and forged price links without retaining an old quote", async () => {
  let dispose!: () => void;
  const api = vi.fn<PhysicalApi>().mockResolvedValueOnce({ item: row() }).mockResolvedValueOnce({
    kind: "lowest_asking_price",
    source: "https://untrusted.example/",
    fetched_at: 1,
    expires_at: 2,
  });
  const m = createRoot((d) => {
    dispose = d;
    return createPhysicalCollection(api);
  });
  await m.open(row());
  await m.consultPrice();
  expect(m.price()).toBeUndefined();
  expect(m.error()).toContain("invalide");
  dispose();
});

it("does not overwrite edited scan details when a delayed local match count arrives", async () => {
  let dispose!: () => void;
  const pending = deferred();
  const { m, s } = createRoot((d) => {
    dispose = d;
    const m = createPhysicalCollection(async () => pending.promise);
    return { m, s: createPhysicalScanner(m) };
  });
  s.setCode("036000291452");
  s.scan();
  const id = m.selected()?.id;
  m.setDraftDirty(true);
  pending.resolve({ total: 1 });
  await Promise.resolve();
  await Promise.resolve();
  expect(m.selected()?.id).toBe(id);
  expect(m.draftDirty()).toBe(true);
  await vi.waitFor(() => expect(s.entries()[0]?.existing).toBe(1));
  dispose();
});

it("keeps the scanned occurrence attached when a confirmed edition replaces its draft", async () => {
  let dispose!: () => void;
  const candidate = {
    id: "12345678-1234-1234-1234-123456789abc",
    title: "Exact edition",
    artist: "Example Artist",
    formats: ["CD"],
    date: null,
    country: null,
    label: null,
    catalogue_number: null,
    source: "https://musicbrainz.org/release/12345678-1234-1234-1234-123456789abc",
  };
  const { m, s } = createRoot((d) => {
    dispose = d;
    const m = createPhysicalCollection(async (path, _query, method, body) => {
      if (path.endsWith("physical-identify")) return { candidates: [candidate] };
      if (method === "POST") {
        const change = body as { id: string; item: PhysicalRecord["item"] };
        return { item: { ...row(), id: change.id, item: change.item } };
      }
      return page();
    });
    return { m, s: createPhysicalScanner(m) };
  });
  s.setCode("036000291452");
  s.scan();
  await Promise.resolve();
  await m.identify("036000291452");
  s.accept(candidate);
  const selected = m.selected()!;
  expect(selected.item.musicbrainz).toBe(candidate.id);
  expect(s.active()).toBeDefined();
  await m.save(selected, selected.item);
  s.saved(false);
  expect(s.entries()).toHaveLength(0);
  expect(m.selected()?.item.barcode).toBe("036000291452");
  dispose();
});

it("distinguishes an empty identification from failure and clears it for another copy", async () => {
  let dispose!: () => void;
  const api = vi
    .fn<PhysicalApi>()
    .mockResolvedValueOnce({ candidates: [] })
    .mockRejectedValueOnce(Error("offline"));
  const m = createRoot((d) => {
    dispose = d;
    return createPhysicalCollection(api);
  });
  await m.identify("036000291452");
  expect(m.identificationDone()).toBe(true);
  expect(m.candidates()).toEqual([]);
  expect(m.error()).toBe("");
  m.add();
  expect(m.identificationDone()).toBe(false);
  await m.identify("036000291452");
  expect(m.identificationDone()).toBe(false);
  expect(m.error()).toBe("offline");
  dispose();
});

it("identifies a valid queued barcode automatically and finishes provider failures visibly", async () => {
  let dispose!: () => void;
  const api = vi.fn<PhysicalApi>().mockImplementation(async (path) => {
    if (path.endsWith("physical-identify")) throw Error("MusicBrainz unavailable");
    return { total: 0 };
  });
  const { m, s } = createRoot((cleanup) => {
    dispose = cleanup;
    const m = createPhysicalCollection(api);
    return { m, s: createPhysicalScanner(m) };
  });
  try {
    s.setCode("0602557932447");
    s.scan();
    await vi.waitFor(() =>
      expect(api).toHaveBeenCalledWith("/api/me/v1/physical-identify", {}, "POST", {
        barcode: "0602557932447",
      }),
    );
    await vi.waitFor(() => expect(m.busy()).toBe(false));
    expect(m.error()).toBe("MusicBrainz unavailable");
    expect(m.selected()?.item.barcode).toBe("0602557932447");
    expect(m.identificationDone()).toBe(false);
  } finally {
    dispose();
  }
});

it("automatically reviews a new scan when the open draft is untouched, retaining edited drafts", async () => {
  let dispose!: () => void;
  const api = vi
    .fn<PhysicalApi>()
    .mockImplementation(async (path) =>
      path.endsWith("physical-identify") ? { candidates: [] } : { total: 0 },
    );
  const { m, s } = createRoot((cleanup) => {
    dispose = cleanup;
    const m = createPhysicalCollection(api);
    return { m, s: createPhysicalScanner(m) };
  });
  try {
    m.add();
    s.setCode("0602557932447");
    s.scan();
    await vi.waitFor(() => expect(m.identifiedBarcode()).toBe("0602557932447"));
    await vi.waitFor(() => expect(m.busy()).toBe(false));
    expect(m.selected()?.item.barcode).toBe("0602557932447");
    m.setDraftDirty(true);
    const held = m.selected()?.id;
    s.setCode("036000291452");
    s.scan();
    expect(m.selected()?.id).toBe(held);
    expect(m.identifiedBarcode()).toBe("0602557932447");
    expect(s.entries()).toHaveLength(2);
  } finally {
    dispose();
  }
});

it("refuses photo and loan operations for unsaved copies before issuing any request", async () => {
  const api = vi.fn<PhysicalApi>();
  const held = createRoot((dispose) => ({ model: createPhysicalCollection(api), dispose }));
  const draft = { ...row(), revision: 0 };
  try {
    await held.model.acquireCover(draft);
    await held.model.lend(draft, {
      borrower: "Example",
      contact: "",
      started: "2026-11-26",
      due: "",
      returned: null,
      notes: "",
    });
    await held.model.giveBack(draft, "2026-11-26");
    expect(api).not.toHaveBeenCalled();
  } finally {
    held.dispose();
  }
});
