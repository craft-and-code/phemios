import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { biographyQueries, createBiographyLinker } from "./biography-catalog";
import { useLibrary } from "./context";
import { requestAede } from "../platform/desktop";
import { sourceCapabilities } from "./album-visibility";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
vi.mock("./album-visibility", () => ({ sourceCapabilities: vi.fn() }));
vi.mock("./context", () => ({ useLibrary: vi.fn() }));

it("retires retained track links when a source projection disappears or the biography changes source", () => {
  createRoot((dispose) => {
    const [reference, setReference] = createSignal("artist:owner");
    const [tracks, setTracks] = createSignal([
      {
        reference: "track:one",
        title: "Silver Wings",
        release: null,
        album_title: null,
        track_no: null,
      },
    ]);
    vi.mocked(useLibrary).mockReturnValue({
      artists: () => [],
      albums: () => [],
      publicSnapshot: (source: string) => (source === "server" ? { tracks: tracks() } : undefined),
    } as unknown as ReturnType<typeof useLibrary>);
    const link = createBiographyLinker(reference);
    expect(link()("Silver Wings")[0]?.target?.kind).toBe("tracks");
    setReference("artist:@phemios/local/owner");
    expect(link()("Silver Wings")).toEqual([{ text: "Silver Wings" }]);
    setReference("artist:owner");
    expect(link()("Silver Wings")[0]?.target?.kind).toBe("tracks");
    setTracks([]);
    expect(link()("Silver Wings")).toEqual([{ text: "Silver Wings" }]);
    dispose();
  });
});

it("links encyclopedia prose to the current catalogue without inventing a subject", () =>
  createRoot((dispose) => {
    try {
      const [source, selectSource] = createSignal<"local" | "server">("local");
      const local = "artist:@phemios/local/aurora";
      const remote = "artist:aurora";
      vi.mocked(useLibrary).mockReturnValue({
        source,
        artists: () => [
          { reference: local, name: "Aurore magnétique" },
          { reference: remote, name: "Aurore magnétique" },
        ],
        albums: () => [],
        publicSnapshot: () => undefined,
      } as unknown as ReturnType<typeof useLibrary>);
      const link = createBiographyLinker(() => undefined);
      const target = () => link()("Aurore magnétique")[0]?.target;
      expect(target()).toEqual({ kind: "artist", reference: local });
      selectSource("server");
      expect(target()).toEqual({ kind: "artist", reference: remote });
    } finally {
      dispose();
    }
  }));

it("reuses a supplied long-reader index and admits a subsequent switch to the resident catalogue", () => {
  createRoot((dispose) => {
    const supplied = (text: string) => [{ text }];
    const [override, setOverride] = createSignal<typeof supplied | undefined>(supplied);
    const read = vi.fn(() => undefined);
    vi.mocked(useLibrary).mockReturnValue({
      artists: () => [],
      albums: () => [],
      publicSnapshot: read,
    } as unknown as ReturnType<typeof useLibrary>);
    const link = createBiographyLinker(() => "artist:owner", override);
    expect(link()).toBe(supplied);
    expect(read).not.toHaveBeenCalled();
    setOverride(undefined);
    expect(link()("Retained prose")).toEqual([{ text: "Retained prose" }]);
    expect(read).toHaveBeenCalledWith("server");
    dispose();
  });
});

it("updates available year links after the resident album catalogue changes", () => {
  createRoot((dispose) => {
    const [albums, setAlbums] = createSignal([
      { reference: "release:first", title: "Fictional Record", artist: null, year: 1970, tags: [] },
    ]);
    vi.mocked(useLibrary).mockReturnValue({
      artists: () => [],
      albums,
      publicSnapshot: () => undefined,
    } as unknown as ReturnType<typeof useLibrary>);
    const link = createBiographyLinker(() => "artist:solo");
    expect(link()("En 1970.").find((part) => part.target)?.target).toEqual({
      kind: "year",
      year: 1970,
    });
    setAlbums([]);
    expect(link()("En 1970.")).toEqual([{ text: "En 1970." }]);
    dispose();
  });
});

it("uses on-demand links scoped to the text, source and publication", async () => {
  const owner = { nativeSession: "safe" };
  const make = () => ({
    catalog_revision: "11",
    artists: [{ reference: "artist:performer", name: "The Performer", mentioned: false }],
    tracks: [
      {
        reference: "track:exact",
        title: "Silver Wings (live)",
        release: "release:one",
        album_title: "One",
        track_no: 4,
      },
    ],
    albums: [
      { reference: "release:one", title: "One", artist: "artist:performer", year: 1984, tags: [] },
    ],
    genres: ["Heavy Metal"],
    years: [1984],
  });
  vi.mocked(sourceCapabilities).mockResolvedValue(["biography_links_v1"]);
  vi.mocked(requestAede).mockImplementationOnce(async () => make());
  const [text, setText] = createSignal("Silver Wings en 1984. Heavy Metal.");
  const [session, setSession] = createSignal<typeof owner | undefined>(owner);
  vi.mocked(useLibrary).mockReturnValue({
    artists: () => [],
    albums: () => [],
    serverSession: session,
    parental: { viewScope: () => "open" },
    publicSnapshot: () => ({ catalogueOnDemand: { revision: "11" } }),
  } as unknown as ReturnType<typeof useLibrary>);
  const { link, dispose } = createRoot((dispose) => ({
    dispose,
    link: createBiographyLinker(() => "artist:current", undefined, text),
  }));
  try {
    await vi.waitFor(() => {
      const parts = link()(text()).flatMap((part) => (part.target ? [part.target] : []));
      expect(parts).toEqual([
        {
          kind: "tracks",
          tracks: [expect.objectContaining({ reference: "track:exact", artist: "The Performer" })],
        },
        { kind: "year", year: 1984 },
        { kind: "genre", name: "Heavy Metal" },
      ]);
    });
    expect(requestAede).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/presentation/biography-links",
      {},
      "POST",
      { text: text() },
      "server",
      owner,
    );
    expect(link()("The Performer")).toEqual([{ text: "The Performer" }]);
    setSession(undefined);
    expect(link()("Silver Wings")).toEqual([{ text: "Silver Wings" }]);
    setText("Different biography");
    expect(requestAede).toHaveBeenCalledTimes(1);
  } finally {
    dispose();
  }
});

it("restores the same article links synchronously within its catalogue and account scope", async () => {
  const owner = { nativeSession: "42" };
  const [session, setSession] = createSignal<typeof owner | undefined>(owner);
  const [revision, setRevision] = createSignal("13");
  const prose = "Aster Vale appears in the article.";
  const article = { text: prose };
  const expected = { kind: "artist", reference: "artist:aster" };
  vi.mocked(sourceCapabilities).mockResolvedValue(["biography_links_v1"]);
  vi.mocked(requestAede)
    .mockClear()
    .mockResolvedValueOnce({
      catalog_revision: "13",
      artists: [{ reference: "artist:aster", name: "Aster Vale", mentioned: true }],
      albums: [],
      tracks: [],
      genres: [],
      years: [],
    });
  vi.mocked(useLibrary).mockReturnValue({
    artists: () => [],
    albums: () => [],
    serverSession: session,
    parental: { viewScope: () => "open" },
    publicSnapshot: () => ({ catalogueOnDemand: { revision: revision() } }),
  } as unknown as ReturnType<typeof useLibrary>);
  const mount = () =>
    createRoot((dispose) => ({
      dispose,
      link: createBiographyLinker(
        () => "artist:current",
        undefined,
        () => prose,
        () => article,
      ),
    }));
  const first = mount();
  try {
    await vi.waitFor(() => expect(first.link()(prose)[0]?.target).toEqual(expected));
  } finally {
    first.dispose();
  }
  const returned = mount();
  try {
    expect(returned.link()(prose)[0]?.target).toEqual(expected);
    expect(requestAede).toHaveBeenCalledTimes(1);
    setRevision("14");
    expect(returned.link()(prose)).toEqual([{ text: prose }]);
    setSession(undefined);
    setRevision("13");
    expect(returned.link()(prose)).toEqual([{ text: prose }]);
  } finally {
    returned.dispose();
  }
});

it("preserves names across chunks and stays within the native JSON request budget", () => {
  const budget = 16 * 1024;
  const prose = "x".repeat(budget - 17) + " Trent Reznor " + '山🎶"\\\n\u0001'.repeat(2500);
  const chunks = biographyQueries(prose);
  expect(chunks.length).toBeGreaterThan(2);
  expect(chunks[0]).not.toContain("Trent Reznor");
  expect(chunks[1]).toContain("Trent Reznor");
  for (const text of chunks) {
    expect(new TextEncoder().encode(JSON.stringify({ text })).byteLength).toBeLessThanOrEqual(
      budget,
    );
    expect(text).not.toMatch(/[\uD800-\uDFFF]/u);
  }
});
