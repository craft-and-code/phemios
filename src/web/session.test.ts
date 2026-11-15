import { afterEach, expect, it, vi } from "vitest";
import { WebSession } from "./session";
const login = (id: string, parental = false) =>
  new Response(
    JSON.stringify({
      token: id === "first" ? "a".repeat(64) : "b".repeat(64),
      account: { id, username: id, role: "user", parental_enabled: parental },
    }),
  );
afterEach(() => vi.unstubAllGlobals());
it("forwards bearer credentials only in headers and destroys local identity before deferred logout", async () => {
  let finish!: (response: Response) => void;
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(login("first"))
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
  vi.stubGlobal("fetch", fetcher);
  const retire = vi.fn(),
    session = new WebSession("https://music.example", retire);
  await session.login("https://music.example", "first", "password");
  const retired = session.logout();
  expect(session.current()).toBeUndefined();
  expect(retire).toHaveBeenCalledTimes(2);
  const [url, options] = fetcher.mock.calls[1]!;
  expect(url).not.toContain("a".repeat(64));
  expect(options.headers.Authorization).toBe(`Bearer ${"a".repeat(64)}`);
  expect(options.credentials).toBe("omit");
  expect(options.redirect).toBe("error");
  finish(new Response(null, { status: 204 }));
  await retired;
});
it("does not let a replaced login adopt a later generation after waiting for logout", async () => {
  let releaseLogout!: (response: Response) => void;
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(login("first"))
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseLogout = resolve;
        }),
    )
    .mockResolvedValueOnce(login("second"));
  vi.stubGlobal("fetch", fetcher);
  const session = new WebSession("https://music.example", () => {});
  await session.login("https://music.example", "first", "password");
  const pending = session.login("https://music.example", "old", "password").catch((error) => error);
  await session.login("https://music.example", "second", "password");
  releaseLogout(new Response(null, { status: 204 }));
  expect(await pending).toBeInstanceOf(Error);
  expect(session.current()?.account.id).toBe("second");
  expect(fetcher).toHaveBeenCalledTimes(3);
});
it("retires an already dispatched data response on account replacement", async () => {
  let finish!: (response: Response) => void;
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(login("first"))
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  const session = new WebSession("https://music.example", () => {});
  await session.login("https://music.example", "first", "password");
  const request = session.request("/api/v1/status").catch((error) => error);
  await session.logout();
  finish(new Response('{"private":"old-owner"}'));
  expect(await request).toBeInstanceOf(Error);
});
it("refuses supervised export playback and does not retain that account", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(login("first", true))
      .mockResolvedValue(new Response(null, { status: 204 })),
  );
  const session = new WebSession("https://music.example", () => {});
  await expect(session.login("https://music.example", "first", "password")).rejects.toThrow(
    "supervisé",
  );
  expect(session.current()).toBeUndefined();
});

it("logout aborts a dispatched login and refuses a late minted session", async () => {
  let finish!: (response: Response) => void;
  let signal!: AbortSignal;
  const fetcher = vi
    .fn()
    .mockImplementationOnce((_url, options) => {
      signal = options.signal;
      return new Promise((resolve) => {
        finish = resolve;
      });
    })
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  const session = new WebSession("https://music.example", () => {});
  const loginRequest = session.login("https://music.example", "first", "password").catch((e) => e);
  for (let i = 0; i < 4; i++) await Promise.resolve();
  await session.logout();
  expect(signal.aborted).toBe(true);
  finish(login("first"));
  expect(await loginRequest).toBeInstanceOf(Error);
  expect(session.current()).toBeUndefined();
  expect(fetcher).toHaveBeenLastCalledWith(
    "https://music.example/api/auth/v1/session",
    expect.objectContaining({
      method: "DELETE",
      headers: { Authorization: `Bearer ${"a".repeat(64)}` },
    }),
  );
});
it("a cancelled media plan cannot start an original-file request", async () => {
  let finish!: (response: Response) => void;
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(login("first"))
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
  vi.stubGlobal("fetch", fetcher);
  const session = new WebSession("https://music.example", () => {});
  await session.login("https://music.example", "first", "password");
  const controller = new AbortController();
  const request = session.media("track:first", controller.signal).catch((e) => e);
  controller.abort();
  finish(
    new Response(
      JSON.stringify({ items: [{ reference: "track:first", stamp: "stamp", bytes: 50 }] }),
    ),
  );
  expect(await request).toBeInstanceOf(Error);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("live supervision retires Web audio instead of using unaccounted original exports", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(login("first"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ policy: { enabled: true } }))),
  );
  const retire = vi.fn(),
    session = new WebSession("https://music.example", retire);
  await session.login("https://music.example", "first", "password");
  retire.mockClear();
  await expect(session.request("/api/me/v1/parental")).rejects.toThrow("desktop");
  expect(retire).toHaveBeenCalledOnce();
});

it.each(["library_folder_denied", "other"])(
  "reports a folder permission denial only for the explicit code: %s",
  async (code) => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(login("first"))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: { code, message: "untrusted" } }), { status: 403 }),
        ),
    );
    const session = new WebSession("https://music.example", () => {});
    await session.login("https://music.example", "first", "password");
    await expect(session.request("/api/me/v1/folders")).rejects.toThrow(
      code === "library_folder_denied" ? "droits d’accès" : "403",
    );
    expect(session.current()?.account.id).toBe("first");
  },
);

it.each([
  ["/api/me/v1/folders", "Le dossier a changé ; actualisez la vue."],
  ["/api/me/v1/folders/content", "Le fichier a changé. Actualisez le dossier."],
])(
  "reports a changed folder revision on %s without repeating the request",
  async (path, message) => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(login("first"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: "library_folders", message: "untrusted" } }), {
          status: 409,
        }),
      );
    vi.stubGlobal("fetch", fetcher);
    const session = new WebSession("https://music.example", () => {});
    await session.login("https://music.example", "first", "password");
    await expect(session.request(path)).rejects.toThrow(message);
    expect(fetcher).toHaveBeenCalledTimes(2);
  },
);

it("reports a radio note conflict without retrying a write or echoing remote text", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(login("first"))
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: { code: "radio_note_changed", message: "remote text" } }),
        { status: 409 },
      ),
    );
  vi.stubGlobal("fetch", fetcher);
  const session = new WebSession("https://music.example", () => {});
  await session.login("https://music.example", "first", "password");
  await expect(
    session.request("/api/me/v1/radio-note", {}, "PUT", { expected: "old", note: "edit" }),
  ).rejects.toThrow("La note a changé. Actualisez-la avant de réessayer.");
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("keeps only bounded client-declared listening writes alive during page dismissal", async () => {
  const fetcher = vi
    .fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ accepted: true, client_declared: true })),
    )
    .mockResolvedValueOnce(login("first"));
  vi.stubGlobal("fetch", fetcher);
  const session = new WebSession("https://music.example", () => {});
  await session.login("https://music.example", "first", "password");
  await session.request("/api/me/v1/external-listening", {}, "POST", { event_id: "example" });
  expect(fetcher.mock.calls[1]?.[1]).toMatchObject({
    keepalive: true,
    credentials: "omit",
    headers: { Authorization: "Bearer " + "a".repeat(64) },
  });
  await session.request("/api/v1/status");
  expect(fetcher.mock.calls[2]?.[1]?.keepalive).toBeUndefined();
});

it("keeps a million-track SQLite source out of the Web snapshot", async () => {
  const origin = "https://aede.example";
  let trackRevision = "7";
  const fetch = vi.fn(async (address: string) => {
    const url = new URL(address);
    if (url.pathname === "/api/auth/v1/session") {
      return Response.json({
        token: "a".repeat(64),
        account: { id: "fixture", username: "fixture", role: "user" },
      });
    }
    const tracks = url.pathname.endsWith("/tracks");
    return Response.json({
      offset: 0,
      scanned_at: 42,
      catalog_revision: tracks ? trackRevision : "7",
      total: tracks ? 1_000_000 : 0,
      items: tracks ? Array.from({ length: 200 }, (_, id) => ({ reference: `track:${id}` })) : [],
      ...(tracks ? { tracks_on_demand: true } : {}),
    });
  });
  vi.stubGlobal("fetch", fetch);
  const client = new WebSession(origin, () => {});
  await client.login(origin, "fixture", "fixture");
  const snapshot = await client.snapshot();
  expect(snapshot).toMatchObject({ artists: [], albums: [], scannedAt: 42, tracksOnDemand: true });
  expect(snapshot).not.toHaveProperty("tracks");
  const requests = fetch.mock.calls.map(([address]) => new URL(address));
  expect(
    requests
      .filter((url) => url.pathname.endsWith("/tracks"))
      .map((url) => url.searchParams.get("offset")),
  ).toEqual(["0"]);
  trackRevision = "8";
  await expect(client.snapshot()).rejects.toThrow(/catalogue a changé/);
});

it("uses the catalogue summary without requesting album, label or track pages", async () => {
  const origin = "https://aede.example";
  const manifest = {
    artists: 8334,
    albums: 83334,
    tracks: 1000000,
    labels: 20,
    revision: "7",
    years: [1970, 2024],
  };
  const fetcher = vi.fn(async (address: string) => {
    const url = new URL(address);
    if (url.pathname === "/api/auth/v1/session") return login("first");
    expect(url.pathname).toBe("/api/v1/presentation/artists");
    expect(url.searchParams.get("limit")).toBe("1");
    return Response.json({
      scanned_at: 42,
      offset: 0,
      limit: 1,
      total: 8334,
      catalog_revision: "7",
      items: [{ reference: "artist:first" }],
      catalogue_on_demand: manifest,
    });
  });
  vi.stubGlobal("fetch", fetcher);
  const client = new WebSession(origin, () => {});
  await client.login(origin, "first", "password");
  expect(await client.snapshot()).toMatchObject({
    artists: [],
    albums: [],
    tracksOnDemand: true,
    catalogueOnDemand: manifest,
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("retries a busy catalogue read without replaying mutations or reading after logout", async () => {
  const busy = () => new Response('{"error":{"code":"inspection_busy"}}', { status: 429 });
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(login("first"))
    .mockResolvedValueOnce(new Response('{"error":{"code":"catalog_reloading"}}', { status: 503 }))
    .mockResolvedValueOnce(new Response('{"total":120}'))
    .mockResolvedValueOnce(busy())
    .mockResolvedValueOnce(busy())
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  const session = new WebSession("https://music.example", () => {});
  await session.login("https://music.example", "first", "password");
  const albums = "/api/v1/presentation/albums";
  await expect(session.request(albums, { offset: "0" })).resolves.toEqual({ total: 120 });
  expect(fetcher.mock.calls.slice(1, 3).map(([url]) => String(url))).toEqual([
    "https://music.example/api/v1/presentation/albums?offset=0",
    "https://music.example/api/v1/presentation/albums?offset=0",
  ]);
  await expect(session.request("/api/me/v1/annotations", {}, "PUT", {})).rejects.toThrow("429");
  expect(fetcher).toHaveBeenCalledTimes(4);
  const pending = session.request(albums).catch((error) => error);
  await session.logout();
  expect(await pending).toBeInstanceOf(Error);
  expect(fetcher).toHaveBeenCalledTimes(6);
});

it("retries a busy cover without retrying a missing image or reading audio again", async () => {
  const busy = () => Response.json({ error: { code: "artwork_busy" } }, { status: 429 });
  const missing = Response.json({ error: { code: "artwork_unavailable" } }, { status: 404 });
  const bytes = Uint8Array.of(137, 80, 78, 71);
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(login("first"))
    .mockResolvedValueOnce(busy())
    .mockResolvedValueOnce(new Response(bytes))
    .mockResolvedValueOnce(missing)
    .mockResolvedValueOnce(busy());
  vi.stubGlobal("fetch", fetcher);
  const session = new WebSession("https://music.example", () => {});
  await session.login("https://music.example", "first", "password");
  const query = { ref: "release:example", kind: "cover" };
  const cover = await session.request("/api/v1/artwork", query, "GET", null, true);
  expect(new Uint8Array(cover as ArrayBuffer)).toEqual(bytes);
  expect(fetcher.mock.calls[1]![0]).toEqual(fetcher.mock.calls[2]![0]);
  await expect(session.request("/api/v1/artwork", query, "GET", null, true)).rejects.toThrow("404");
  await expect(
    session.request("/api/me/v1/exports/original", {}, "GET", null, true),
  ).rejects.toThrow("429");
  expect(fetcher).toHaveBeenCalledTimes(5);
});
