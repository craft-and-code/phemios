import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { requestAede } from "../platform/desktop";
import { createArtistDiscographyRead } from "./artist-discography-read";
import type { ReleaseCategory } from "./release-types";
import type { AccountSession, Snapshot } from "./server";

const { useLibrary } = vi.hoisted(() => ({ useLibrary: vi.fn() }));
vi.mock("./context", () => ({ useLibrary }));
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));

const request = vi.mocked(requestAede);
const nativeRef = "artist:@phemios/local/field-notes";
const webRef = "artist:field-notes";
const fixture = {
  artists: [],
  albums: [],
  server: "https://fixture.invalid",
  accountId: "account",
  scannedAt: 42,
  catalogueOnDemand: { artists: 2, albums: 205, labels: 2, tracks: 2000, revision: "7" },
} satisfies Snapshot;
const login = (native: boolean): AccountSession => ({
  server: fixture.server,
  account: { id: "account", role: "user", username: "name" },
  ...(native ? { nativeSession: "session-1" } : {}),
});
const edition = (id: string, prefix: string, type: ReleaseCategory) => ({
  reference: "release:" + prefix + id,
  artist: "artist:" + prefix + "field-notes",
  title: id,
  year: null,
  tags: [],
  compilation: false,
  release_category: type,
});
const rows = (query: Record<string, string>, local: boolean) => {
  const prefix = local ? "@phemios/local/" : "";
  const offset = Number(query.offset);
  const contributionOffset = Number(query.contribution_offset ?? 0);
  const all = [
    ...Array.from({ length: 51 }, (_, i) => edition("Album " + i, prefix, "album")),
    edition("Early EP", prefix, "ep"),
  ];
  const selected = query.release_category
    ? all.filter((row) => row.release_category === query.release_category)
    : all;
  const guest = Array.from({ length: 51 }, (_, i) => edition("Guest " + i, prefix, "live"));
  return {
    scanned_at: 42,
    catalog_revision: "7",
    offset,
    total: selected.length,
    limit: 50,
    principal: true,
    categories: { album: 51, ep: 1 },
    items: selected.slice(offset, offset + 50),
    contributions: {
      offset: contributionOffset,
      total: guest.length,
      items: guest.slice(contributionOffset, contributionOffset + 50),
    },
  };
};
afterEach(() => request.mockReset());

it.each([true, false])(
  "uses the current native or Web artist scope to filter beyond the visible page (native=%s)",
  async (native) => {
    const owner = login(native);
    const source = native ? "local" : "server";
    const artist = native ? nativeRef : webRef;
    const [session, setSession] = createSignal<AccountSession | undefined>(owner);
    const [selected, select] = createSignal<ReleaseCategory>();
    useLibrary.mockReturnValue({
      sessionFor: session,
      publicSnapshot: () => fixture,
      parental: { viewScope: () => "policy" },
    });
    let finish: (() => void) | undefined;
    request.mockImplementation(async (path, query) => {
      if (path === "/api/v1/status") return { capabilities: ["artist_discography_categories_v1"] };
      const result = rows(query ?? {}, native);
      if (query?.release_category)
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
      return result;
    });
    const { model, dispose } = createRoot((dispose) => ({
      model: createArtistDiscographyRead(() => artist, selected),
      dispose,
    }));
    try {
      await vi.waitFor(() => expect(model.selected()?.items).toHaveLength(50));
      expect(model.summary()?.counts).toEqual({ album: 51, ep: 1 });
      expect(model.selected()?.items.every((row) => row.releaseCategory === "album")).toBe(true);
      model.setOffset(50);
      model.setContributionOffset(50);
      await vi.waitFor(() => expect(model.selected()?.items).toHaveLength(2));
      const held = model.contributions();
      select("ep");
      await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
      expect(model.offset()).toBe(0);
      expect(model.contributionOffset()).toBe(50);
      expect(model.summary()?.counts.ep).toBe(1);
      expect(model.contributions()).toBe(held);
      expect(request).toHaveBeenLastCalledWith(
        "/api/v1/presentation/albums",
        {
          artist,
          discography: "true",
          offset: "0",
          limit: "50",
          release_category: "ep",
          contribution_offset: "50",
        },
        "GET",
        null,
        source,
        owner,
      );
      finish?.();
      await vi.waitFor(() =>
        expect(model.selected()?.items.map((row) => row.title)).toEqual(["Early EP"]),
      );

      select("album");
      await vi.waitFor(() => expect(request.mock.lastCall?.[1]?.release_category).toBe("album"));
      setSession(undefined);
      finish?.();
      expect(model.summary()).toBeUndefined();
      expect(model.selected()).toBeUndefined();
      expect(model.contributions()).toBeUndefined();
    } finally {
      dispose();
    }
  },
);

it("detects a legacy SQLite engine without attempting unsupported filtering", async () => {
  const owner = login(false);
  useLibrary.mockReturnValue({
    sessionFor: () => owner,
    publicSnapshot: () => fixture,
    parental: { viewScope: () => "policy" },
  });
  request.mockResolvedValue({ capabilities: [] });
  const { model, dispose } = createRoot((dispose) => ({
    model: createArtistDiscographyRead(
      () => webRef,
      () => undefined,
    ),
    dispose,
  }));
  try {
    await vi.waitFor(() => expect(model.unsupported()).toBe(true));
    expect(model.indexed()).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    dispose();
  }
});

it("lets a confirmed refresh clear an unavailable type without clearing a pending selection", async () => {
  const owner = login(false);
  const [snapshot, setSnapshot] = createSignal<Snapshot>(fixture);
  const [category, select] = createSignal<ReleaseCategory | undefined>("ep");
  useLibrary.mockReturnValue({
    sessionFor: () => owner,
    publicSnapshot: snapshot,
    parental: { viewScope: () => "policy" },
  });
  let finishRefresh: (() => void) | undefined;
  request.mockImplementation(async (path, query = {}) => {
    if (path === "/api/v1/status") return { capabilities: ["artist_discography_categories_v1"] };
    const result = rows(query, false);
    if (snapshot().catalogueOnDemand?.revision === "7") return result;
    const revised = { ...result, catalog_revision: "8", categories: { album: 51 } };
    if (query.release_category === "ep") {
      await new Promise<void>((resolve) => {
        finishRefresh = resolve;
      });
      return { ...revised, total: 0, items: [] };
    }
    return { ...revised, total: 51 };
  });
  const { model, dispose } = createRoot((dispose) => ({
    model: createArtistDiscographyRead(
      () => webRef,
      category,
      () => select(undefined),
    ),
    dispose,
  }));
  try {
    await vi.waitFor(() => expect(model.selected()?.items[0]?.title).toBe("Early EP"));
    setSnapshot({ ...fixture, catalogueOnDemand: { ...fixture.catalogueOnDemand, revision: "8" } });
    await vi.waitFor(() => expect(finishRefresh).toBeTypeOf("function"));
    expect(category()).toBe("ep");
    finishRefresh?.();
    await vi.waitFor(() => expect(category()).toBeUndefined());
    await vi.waitFor(() => expect(model.selected()?.items[0]?.title).toBe("Album 0"));
  } finally {
    dispose();
  }
});

it("publishes fresh rows in both windows even when the requested offsets stay the same", async () => {
  const owner = login(false);
  useLibrary.mockReturnValue({
    sessionFor: () => owner,
    publicSnapshot: () => fixture,
    parental: { viewScope: () => "policy" },
  });
  let updated = false;
  request.mockImplementation(async (path, query = {}) => {
    if (path === "/api/v1/status") return { capabilities: ["artist_discography_categories_v1"] };
    const result = rows(query, false);
    if (!updated) return result;
    const firstAlbum = result.items[0];
    const firstGuest = result.contributions.items[0];
    if (firstAlbum) firstAlbum.title = "Fresh album";
    if (firstGuest) firstGuest.title = "Fresh appearance";
    return result;
  });
  const { model, dispose } = createRoot((dispose) => ({
    model: createArtistDiscographyRead(
      () => webRef,
      () => undefined,
    ),
    dispose,
  }));
  try {
    await vi.waitFor(() => expect(model.selected()?.items[0]?.title).toBe("Album 0"));
    expect(model.contributions()?.items[0]?.title).toBe("Guest 0");
    updated = true;
    await model.refetch();
    expect(model.selected()?.items[0]?.title).toBe("Fresh album");
    expect(model.contributions()?.items[0]?.title).toBe("Fresh appearance");
  } finally {
    dispose();
  }
});

it("restores the confirmed discography synchronously when returning from an album", async () => {
  const owner = login(false);
  useLibrary.mockReturnValue({
    sessionFor: () => owner,
    publicSnapshot: () => fixture,
    parental: { viewScope: () => "policy" },
  });
  request.mockImplementation(async (path, query = {}) =>
    path === "/api/v1/status"
      ? { capabilities: ["artist_discography_categories_v1"] }
      : rows(query, false),
  );
  const open = () =>
    createRoot((dispose) => ({
      view: createArtistDiscographyRead(
        () => webRef,
        () => undefined,
      ),
      dispose,
    }));
  const first = open();
  try {
    await vi.waitFor(() => expect(first.view.selected()?.items[0]?.title).toBe("Album 0"));
  } finally {
    first.dispose();
  }
  const back = open();
  try {
    expect(back.view.pendingCapability()).toBe(false);
    expect(back.view.selected()?.items[0]?.title).toBe("Album 0");
    expect(back.view.contributions()?.items[0]?.title).toBe("Guest 0");
  } finally {
    back.dispose();
  }
});

it.each([true, false])(
  "sends the edition layout only to compatible engines (%s)",
  async (supported) => {
    const owner = login(false);
    const [separate, setSeparate] = createSignal(true);
    useLibrary.mockReturnValue({
      sessionFor: () => owner,
      publicSnapshot: () => fixture,
      parental: { viewScope: () => "policy" },
    });
    const layouts: (string | undefined)[] = [];
    request.mockImplementation(async (path, query = {}) => {
      if (path === "/api/v1/status")
        return {
          capabilities: [
            "artist_discography_categories_v1",
            ...(supported ? ["artist_discography_edition_layout_v1"] : []),
          ],
        };
      layouts.push(query.separate_editions);
      return rows(query, false);
    });
    const { model, dispose } = createRoot((dispose) => ({
      model: createArtistDiscographyRead(
        () => webRef,
        () => undefined,
        () => {},
        separate,
      ),
      dispose,
    }));
    try {
      await vi.waitFor(() => expect(model.selected()?.items[0]?.title).toBe("Album 0"));
      expect(layouts).toEqual([supported ? "true" : undefined]);
      if (supported) {
        setSeparate(false);
        await vi.waitFor(() => expect(layouts).toEqual(["true", undefined]));
      }
    } finally {
      dispose();
    }
  },
);
