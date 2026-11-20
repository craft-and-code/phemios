import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createPersonalReads } from "./personal-reads";
import type { AccountSession } from "./server";
import type { Section } from "../navigation/routes";
const account: AccountSession = {
  server: "http://127.0.0.1:3413",
  account: { id: "listener", username: "listener", role: "user" },
};
const settle = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
it("only loads the collection gallery when its view is enabled", async () => {
  let dispose!: () => void;
  let finish!: (value: unknown) => void;
  const request = vi.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const [enabled, setEnabled] = createSignal(false);
  const reads = createRoot((cleanup) => {
    dispose = cleanup;
    return createPersonalReads(
      () => "collections",
      () => account,
      () => 0,
      request,
      {
        source: () => "local",
        enabled,
      },
    );
  });
  try {
    await settle();
    expect(request).not.toHaveBeenCalled();
    setEnabled(true);
    await settle();
    expect(request).toHaveBeenCalledOnce();
    expect(reads.loading()).toBe(true);

    setEnabled(false);
    finish({ items: [], total: 0 });
    await settle();
    expect(reads.page()).toBeUndefined();
    expect(reads.loading()).toBe(false);
  } finally {
    dispose();
  }
});
it("keeps a failed history read visible without throwing or trapping navigation", async () => {
  let dispose!: () => void;
  const request = vi.fn().mockRejectedValue(new Error("History unavailable"));
  const view = createRoot((cleanup) => {
    dispose = cleanup;
    const [section, setSection] = createSignal<Section>("history");
    const reads = createPersonalReads(
      section,
      () => account,
      () => 0,
      request,
    );
    return { ...reads, setSection };
  });
  try {
    await settle();
    expect(() => view.page()).not.toThrow();
    expect(view.page()?.error).toContain("History unavailable");
    view.setSection("favourites");
    await settle();
    expect(view.page()?.data).toBeUndefined();
    request.mockResolvedValueOnce({ items: [], total: 0 });
    view.setSection("history");
    await settle();
    expect(view.page()?.data?.items).toEqual([]);
    expect(view.page()?.error).toBeUndefined();
  } finally {
    dispose();
  }
});
it("rejects malformed pages without mounting invalid history rows", async () => {
  let dispose!: () => void;
  const request = vi.fn().mockResolvedValue({ items: null, total: 1 });
  const reads = createRoot((cleanup) => {
    dispose = cleanup;
    return createPersonalReads(
      () => "history",
      () => account,
      () => 0,
      request,
    );
  });
  try {
    await settle();
    expect(reads.page()?.error).toContain("invalide");
    expect(reads.history()).toEqual([]);
  } finally {
    dispose();
  }
});
it("retains an unavailable history track as a diagnostic and fetches no data after logout", async () => {
  let dispose!: () => void;
  const request = vi
    .fn()
    .mockResolvedValueOnce({
      items: [{ track: "track:missing", at: 100, ms_played: null, completed: null }],
      total: 1,
    })
    .mockRejectedValue(new Error("Missing"));
  const view = createRoot((cleanup) => {
    dispose = cleanup;
    const [session, setSession] = createSignal<AccountSession | undefined>(account);
    return {
      ...createPersonalReads(
        () => "history",
        session,
        () => 0,
        request,
      ),
      setSession,
    };
  });
  try {
    await settle();
    expect(view.history()?.[0]?.title).toBe("Piste indisponible");
    view.setSession(undefined);
    await settle();
    expect(view.history()).toEqual([]);
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    dispose();
  }
});

it("refreshes confirmed history while visible, preserves rows, and stops after logout", async () => {
  vi.useFakeTimers();
  let dispose!: () => void;
  let items: unknown[] = [];
  const request = vi.fn(async (path: string) =>
    path.endsWith("/history") ? { items, total: items.length } : { title: "First", release: null },
  );
  const view = createRoot((cleanup) => {
    dispose = cleanup;
    const [session, setSession] = createSignal<AccountSession | undefined>(account);
    return {
      ...createPersonalReads(
        () => "history",
        session,
        () => 0,
        request,
      ),
      setSession,
    };
  });
  try {
    await settle();
    items = [{ track: "track:first", at: 1, ms_played: 4000, completed: true }];
    await vi.advanceTimersByTimeAsync(2100);
    await settle();
    expect(view.history()[0]?.title).toBe("First");
    await vi.advanceTimersByTimeAsync(2100);
    expect(request.mock.calls.filter(([path]) => path.endsWith("/track"))).toHaveLength(1);
    view.setSession(undefined);
    await settle();
    const count = request.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10000);
    expect(request).toHaveBeenCalledTimes(count);
    expect(view.history()).toEqual([]);
  } finally {
    dispose();
    vi.useRealTimers();
  }
});

it("hides the previous owner's retained history while a replacement account read is pending", async () => {
  let dispose!: () => void, complete!: (value: unknown) => void;
  let pending = false;
  const request = vi.fn(async (path: string) =>
    path.endsWith("/track")
      ? { title: "Private history", release: null }
      : pending
        ? new Promise((resolve) => {
            complete = resolve;
          })
        : { items: [{ track: "track:first", at: 1, ms_played: 1000, completed: false }], total: 1 },
  );
  const view = createRoot((cleanup) => {
    dispose = cleanup;
    const [session, setSession] = createSignal<AccountSession | undefined>(account);
    return {
      ...createPersonalReads(
        () => "history",
        session,
        () => 0,
        request,
      ),
      setSession,
    };
  });
  try {
    await settle();
    expect(view.history()[0]?.title).toBe("Private history");
    pending = true;
    view.setSession({ ...account, account: { id: "other", username: "other", role: "user" } });
    await settle();
    expect(view.history()).toEqual([]);
    complete({ items: [], total: 0 });
    await settle();
    expect(view.history()).toEqual([]);
  } finally {
    dispose();
  }
});

it("keeps settled history resident and silent throughout a pending background read", async () => {
  vi.useFakeTimers();
  let dispose!: () => void, complete!: (value: unknown) => void;
  let pending = false;
  const data = {
    items: [{ track: "track:first", at: 1, ms_played: 1000, completed: false }],
    total: 1,
  };
  const request = vi.fn(async (path: string) =>
    path.endsWith("/track")
      ? { title: "Resident", release: null }
      : pending
        ? new Promise((resolve) => {
            complete = resolve;
          })
        : data,
  );
  const reads = createRoot((cleanup) => {
    dispose = cleanup;
    return createPersonalReads(
      () => "history",
      () => account,
      () => 0,
      request,
    );
  });
  try {
    await settle();
    const row = reads.history()[0];
    pending = true;
    await vi.advanceTimersByTimeAsync(2100);
    expect(reads.loading()).toBe(false);
    expect(reads.history()[0]).toBe(row);
    complete({
      ...data,
      items: [{ track: "track:next", at: 2, ms_played: 2000, completed: true }, ...data.items],
      total: 2,
    });
    await settle();
    expect(reads.history()).toHaveLength(2);
    expect(reads.history()[1]).toBe(row);
  } finally {
    dispose();
    vi.useRealTimers();
  }
});

it("stops track resolution after logout even when the outstanding read rejects", async () => {
  let dispose!: () => void, reject!: (error: Error) => void;
  const request = vi.fn(async (path: string) =>
    path.endsWith("/history")
      ? {
          items: ["one", "two"].map((name) => ({
            track: `track:${name}`,
            at: 1,
            ms_played: null,
            completed: null,
          })),
          total: 2,
        }
      : new Promise((_resolve, fail) => {
          reject = fail;
        }),
  );
  const view = createRoot((cleanup) => {
    dispose = cleanup;
    const [session, setSession] = createSignal<AccountSession | undefined>(account);
    return {
      ...createPersonalReads(
        () => "history",
        session,
        () => 0,
        request,
      ),
      setSession,
    };
  });
  try {
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    view.setSession(undefined);
    reject(new Error("Track read interrupted"));
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    expect(view.history()).toEqual([]);
  } finally {
    dispose();
  }
});

it("hides retained personal pages after logout and re-login with the same session object", async () => {
  let dispose!: () => void;
  const [session, setSession] = createSignal<AccountSession | undefined>(account);
  const request = vi
    .fn()
    .mockResolvedValueOnce({
      items: [{ name: "Private rule", expression: "played:>=0" }],
      total: 1,
    })
    .mockImplementation(() => new Promise(() => {}));
  const reads = createRoot((end) => {
    dispose = end;
    return createPersonalReads(
      () => "collections",
      session,
      () => 0,
      request,
    );
  });
  try {
    await settle();
    expect(reads.page()?.data?.total).toBe(1);
    setSession(undefined);
    setSession(account);
    expect(reads.page()).toBeUndefined();
  } finally {
    dispose();
  }
});

it("retains background history identity but hides it immediately after reader disposal", async () => {
  let dispose!: () => void;
  const request = vi.fn(async (path: string) =>
    path.endsWith("/history")
      ? { items: [{ track: "track:one", at: 1, ms_played: 1000, completed: true }], total: 1 }
      : { title: "One", release: null },
  );
  const reads = createRoot((end) => {
    dispose = end;
    return createPersonalReads(
      () => "history",
      () => account,
      () => 0,
      request,
    );
  });
  await settle();
  expect(reads.history()).toHaveLength(1);
  dispose();
  expect(reads.history()).toEqual([]);
  expect(reads.page()).toBeUndefined();
});

it("hydrates a cold history page from its bounded track names, including absent visits", async () => {
  const first = {
    track: "track:first",
    at: 3,
    ms_played: 1000,
    position_ms: 2000,
    completed: false,
  };
  const data = {
    items: [first, { ...first }, { ...first, track: "track:missing", at: 1 }],
    tracks: [{ track: "track:first", title: "First", release: "release:album" }],
    total: 3,
  };
  const request = vi.fn().mockResolvedValue(data);
  const reads = createRoot((dispose) => ({
    ...createPersonalReads(
      () => "history",
      () => account,
      () => 0,
      request,
    ),
    dispose,
  }));
  try {
    await vi.waitFor(() => expect(reads.history()).toHaveLength(3));
    expect(request).toHaveBeenCalledTimes(1);
    expect(
      reads
        .history()
        .slice(0, 2)
        .map((row) => [row.title, row.release, row.position_ms]),
    ).toEqual([
      ["First", "release:album", 2000],
      ["First", "release:album", 2000],
    ]);
    expect(reads.history()[2]).toMatchObject({
      title: "Piste indisponible",
      release: null,
      error: expect.any(String),
    });
    const repeated = reads.history();
    expect(repeated[0]).not.toBe(repeated[1]);
    await reads.refetch();
    expect(reads.history()).toBe(repeated);
  } finally {
    reads.dispose();
  }
});

it("keeps a history page private when the engine returns a cross-source track reference", async () => {
  const request = vi.fn().mockResolvedValue({
    items: [{ track: "track:@phemios/local/other", at: 10, ms_played: 1000, completed: true }],
    total: 1,
  });
  const reads = createRoot((dispose) => ({
    ...createPersonalReads(
      () => "history",
      () => account,
      () => 0,
      request,
      { source: () => "server" },
    ),
    dispose,
  }));
  try {
    await settle();
    expect(reads.page()?.error).toContain("invalide");
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    reads.dispose();
  }
});

it("suspends history polling in a hidden document and refreshes on return", async () => {
  vi.useFakeTimers();
  const fakeDocument = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", fakeDocument);
  const request = vi.fn().mockResolvedValue({ items: [], total: 0 });
  const reads = createRoot((dispose) => ({
    ...createPersonalReads(
      () => "history",
      () => account,
      () => 0,
      request,
    ),
    dispose,
  }));
  try {
    await settle();
    expect(request).toHaveBeenCalledTimes(1);
    fakeDocument.hidden = true;
    fakeDocument.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(request).toHaveBeenCalledTimes(1);
    fakeDocument.hidden = false;
    fakeDocument.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
  } finally {
    reads.dispose();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

it("retires a pre-reset history poll so deleted rows cannot repopulate", async () => {
  let release: (page: unknown) => void = () => {};
  const visit = { track: "track:old", title: "Old", release: null };
  const old = {
    items: [{ ...visit, at: 10, ms_played: 1000, completed: true }],
    total: 1,
    tracks: [visit],
  };
  const request = vi
    .fn()
    .mockResolvedValueOnce(old)
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    )
    .mockResolvedValue({ items: [], total: 0, tracks: [] });
  const reads = createRoot((dispose) => ({
    ...createPersonalReads(
      () => "history",
      () => account,
      () => 0,
      request,
    ),
    dispose,
  }));
  try {
    await settle();
    expect(reads.history()).toHaveLength(1);
    const stale = reads.refetch();
    await reads.refetchAfterHistoryReset();
    release(old);
    await stale;
    expect(reads.history()).toEqual([]);
    expect(reads.page()?.data?.total).toBe(0);
  } finally {
    reads.dispose();
  }
});

it("recovers the last valid history page after deletion on another client", async () => {
  const request = vi.fn().mockResolvedValue({ items: [], total: 52, offset: 100, tracks: [] });
  const reads = createRoot((dispose) => ({
    ...createPersonalReads(
      () => "history",
      () => account,
      () => 100,
      request,
    ),
    dispose,
  }));
  try {
    await settle();
    expect(reads.recoveryOffset()).toBe(50);
  } finally {
    reads.dispose();
  }
});

it("starts a fresh collection read after a write and rejects the older list", async () => {
  let release: (page: unknown) => void = () => {};
  const older = { items: [{ name: "Before" }], total: 1 };
  const newer = { items: [{ name: "After" }], total: 1 };
  const request = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    )
    .mockResolvedValue(newer);
  const reads = createRoot((dispose) => ({
    ...createPersonalReads(
      () => "collections",
      () => account,
      () => 0,
      request,
    ),
    dispose,
  }));
  try {
    await settle();
    await reads.refetchAfterWrite();
    release(older);
    await settle();
    expect(reads.page()?.data).toEqual(newer);
  } finally {
    reads.dispose();
  }
});

it("uses the selected history limit with the edition and credited performer from Aède", async () => {
  const [size, setSize] = createSignal(25);
  const primary = { reference: "artist:credited", name: "Credited performer" };
  const guest = { reference: "artist:guest", name: "Guest performer" };
  const request = vi.fn(async (_path: string, query: Record<string, string>) => ({
    items: [{ track: "track:one", at: 100, ms_played: null, completed: true }],
    tracks: [
      {
        track: "track:one",
        title: "Example track",
        artist: "Credited performer · Guest performer",
        artists: [
          primary,
          query.limit === "200" ? { ...guest, reference: "artist:@phemios/local/guest" } : guest,
        ],
        album: "Example edition",
        release: "release:one",
      },
    ],
    total: 1,
    limit: Number(query.limit),
    offset: 0,
  }));
  let dispose!: () => void;
  const reads = createRoot((cleanup) => {
    dispose = cleanup;
    return createPersonalReads(
      () => "history",
      () => account,
      () => 0,
      request,
      {
        source: () => "server",
        historySize: size,
      },
    );
  });
  try {
    await settle();
    expect(request.mock.calls[0]?.[1].limit).toBe("25");
    expect(reads.history()[0]).toMatchObject({
      artist: "Credited performer · Guest performer",
      artists: [primary, guest],
      album: "Example edition",
    });
    setSize(100);
    await settle();
    expect(request.mock.calls.map(([, query]) => query.limit)).toEqual(["25", "100"]);
    setSize(200);
    await settle();
    expect(reads.page()?.error).toContain("invalide");
    expect(reads.history()).toEqual([]);
  } finally {
    dispose();
  }
});

it("renders a radio visit without requesting a catalogue track", async () => {
  const radio = {
    name: "Station",
    station: "example",
    visit: "visit-one",
    broadcasts: ["Artist — Song"],
  };
  const request = vi.fn().mockResolvedValue({
    items: [{ radio, at: 100, ms_played: 42000, completed: false }],
    tracks: [],
    total: 1,
  });
  let dispose!: () => void;
  const reads = createRoot((end) => {
    dispose = end;
    return createPersonalReads(
      () => "history",
      () => account,
      () => 0,
      request,
    );
  });
  try {
    await settle();
    expect(reads.history()).toMatchObject([{ title: "Station", radio }]);
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    dispose();
  }
});

it("reads a video visit without loading any audio track", async () => {
  const video = {
    name: "Concert film",
    visit: "first-screening",
    artist: "Portishead",
    album: "Magic Doors",
  };
  const request = vi.fn().mockResolvedValue({
    items: [{ video, at: 100, ms_played: 8000, completed: false }],
    tracks: [],
    total: 1,
  });
  let dispose!: () => void;
  const reads = createRoot((end) => {
    dispose = end;
    return createPersonalReads(
      () => "history",
      () => account,
      () => 0,
      request,
    );
  });
  try {
    await settle();
    expect(reads.history()).toMatchObject([
      { title: video.name, artist: "Portishead", album: "Magic Doors", video, track: "" },
    ]);
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    dispose();
  }
});
