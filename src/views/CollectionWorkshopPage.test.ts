import { createRoot, createSignal } from "solid-js";
import { beforeEach, expect, it, vi } from "vitest";
import type { CollectionWorkshopViewProps } from "../components/CollectionWorkshopView";
import type { CollectionWorkshopDialog } from "../components/CollectionWorkshopDialog";
import { parseCatalogTrack } from "../library/track-page";
import type { Snapshot } from "../library/server";
import { CatalogueFacetPublicationChanged } from "../library/catalogue-facets";
import { CollectionWorkshopPage } from "./CollectionWorkshopPage";

const fixture = vi.hoisted(() => ({
  library: vi.fn(),
  save: vi.fn(),
  read: vi.fn(),
  readGenres: vi.fn(),
  view: undefined as CollectionWorkshopViewProps | undefined,
  dialog: undefined as Parameters<typeof CollectionWorkshopDialog>[0] | undefined,
}));
vi.mock("../library/context", () => ({ useLibrary: fixture.library }));
vi.mock("../library/collection-save", () => ({ saveWorkshopCollection: fixture.save }));
vi.mock("../library/catalogue-facets", async (original) => ({
  ...(await original<typeof import("../library/catalogue-facets")>()),
  readTrackGenreFacets: fixture.readGenres,
}));
vi.mock("../library/collection-workshop-read", async (original) => ({
  ...(await original<typeof import("../library/collection-workshop-read")>()),
  readWorkshopPage: fixture.read,
}));
vi.mock("../components/AccountNotice", () => ({ AccountNotice: () => undefined }));
vi.mock("../components/CatalogueArtwork", () => ({ CatalogueArtwork: () => undefined }));
vi.mock("../components/Feedback", () => ({ Feedback: () => undefined }));
vi.mock("../components/CollectionCreationView", () => ({
  CollectionCreationView: (props: { workshop: unknown }) => props.workshop,
  ClassicCollectionForm: () => undefined,
}));
vi.mock("../components/CollectionWorkshopView", () => ({
  CollectionWorkshopView: (props: CollectionWorkshopViewProps) => {
    fixture.view = props;
  },
}));
vi.mock("../components/CollectionWorkshopDialog", () => ({
  CollectionWorkshopDialog: (props: NonNullable<typeof fixture.dialog>) => {
    fixture.dialog = props;
  },
}));

const track = (id: string) =>
  parseCatalogTrack({
    reference: "track:" + id,
    title: id,
    release: null,
    album_title: null,
    disc_no: null,
    track_no: null,
    album_position: null,
    duration_ms: null,
    analysis_available: false,
    spectrum_available: false,
  });
const rows = Array.from({ length: 101 }, (_, index) => track(String(index)));
const view = () => fixture.view!;
const shown = () => view().displayed.map(({ reference }) => reference);
beforeEach(() => {
  fixture.read.mockReset();
  fixture.readGenres.mockReset();
  fixture.save.mockReset();
  fixture.view = undefined;
  fixture.dialog = undefined;
});
function mount(tracks = rows, scannedAt?: number, indexed = false) {
  const owner = { server: "fixture", account: { id: "owner", username: "Owner", role: "user" } };
  const [session, setSession] = createSignal(owner);
  const [unrelated, setUnrelated] = createSignal("pending");
  const [active, setActive] = createSignal("active");
  const navigate = vi.fn();
  const [snapshot, setSnapshot] = createSignal<
    Pick<Snapshot, "scannedAt" | "albums" | "catalogueOnDemand"> | undefined
  >(
    scannedAt === undefined
      ? undefined
      : {
          scannedAt,
          albums: [],
          ...(indexed
            ? { catalogueOnDemand: { artists: 1, albums: 1, labels: 0, tracks: 1, revision: "4" } }
            : {}),
        },
  );
  const sync = vi.fn(async (_source: string) => {});
  fixture.library.mockReturnValue({
    session,
    source: () => "server",
    publicSnapshot: snapshot,
    sync,
    parental: {
      viewScope: (source?: "local" | "server") =>
        source === "server" ? active() : source === "local" ? unrelated() : active() + unrelated(),
    },
    player: { canStart: () => false },
  });
  fixture.read.mockImplementation(async (_source, _owner, _expression, offset: number) => ({
    items: tracks.slice(offset, offset + 50),
    total: tracks.length,
    scannedAt: 4,
    revision: "4",
  }));
  const dispose = createRoot((end) => {
    CollectionWorkshopPage({ onNavigate: navigate });
    return end;
  });
  return { dispose, setUnrelated, setActive, setSnapshot, setSession, navigate, sync };
}
async function ready() {
  await vi.waitFor(() => {
    expect(view().total).not.toBeUndefined();
    expect(view().busy).toBe(false);
  });
}
async function redraw() {
  view().onRedraw();
  await ready();
}

it("saves only selected tracks and refuses to open the form for an empty selection", async () => {
  const app = mount();
  try {
    await ready();
    view().onCreate();
    expect(fixture.dialog).toBeUndefined();
    const first = view().displayed[0]!;
    view().onToggle(first);
    view().onCreate();
    expect(fixture.dialog!.count).toBe(1);
    fixture.dialog!.onSave("Jazz");
    await vi.waitFor(() => expect(fixture.save).toHaveBeenCalledOnce());
    expect(fixture.save).toHaveBeenCalledWith(
      "Jazz",
      [first.reference],
      "server",
      expect.any(Object),
      expect.any(Function),
    );
  } finally {
    app.dispose();
  }
});

it("keeps a refused save editable and ignores the accepted reply after the account changes", async () => {
  const app = mount();
  try {
    await ready();
    const chosen = view().displayed[0]!;
    view().onToggle(chosen);
    view().onCreate();
    const dialog = fixture.dialog!;
    fixture.save.mockRejectedValueOnce(Error("Ce nom existe déjà."));
    dialog.onSave("Jazz");
    await vi.waitFor(() => expect(dialog.error).toBe("Ce nom existe déjà."));
    expect(view().kept.has(chosen.reference)).toBe(true);

    let publish!: () => void;
    const completion = new Promise((resolve) => {
      publish = () => resolve({ id: "collection-" + "a".repeat(64), member_count: 1 });
    });
    fixture.save.mockReturnValueOnce(completion);
    dialog.onSave("Jazz bis");
    expect(fixture.save).toHaveBeenCalledTimes(2);
    app.setSession({
      server: "fixture",
      account: { id: "other", username: "Other", role: "user" },
    });
    publish();
    await completion;
    await ready();
    expect(app.navigate).not.toHaveBeenCalled();
    expect(view().kept.size).toBe(0);
  } finally {
    app.dispose();
  }
});

it("offers ten suggestions when the catalogue has enough matches", async () => {
  const app = mount();
  try {
    await ready();
    expect(view().displayed).toHaveLength(10);
    await redraw();
    expect(view().displayed).toHaveLength(10);
  } finally {
    app.dispose();
  }
});

it("keeps the existing draw while checking an unchanged catalogue publication", async () => {
  const app = mount(rows, 4);
  try {
    await ready();
    const chosen = view().displayed[0]!;
    view().onToggle(chosen);
    await redraw();
    const before = view().displayed;
    app.setSnapshot({ scannedAt: 4, albums: [] });
    expect(view().displayed).toBe(before);
    await ready();
    expect(fixture.read.mock.calls.map((call) => call[3])).toEqual([0, 50, 0]);
    expect(view().displayed).toBe(before);
    expect(view().kept.has(chosen.reference)).toBe(true);

    fixture.read.mockResolvedValueOnce({
      items: rows.slice(50, 100),
      total: 51,
      scannedAt: 4,
      revision: "4",
    });
    app.setSnapshot({ scannedAt: 4, albums: [] });
    await ready();
    expect(view().total).toBe(51);
    expect(view().displayed).not.toBe(before);
    expect(view().kept.has(chosen.reference)).toBe(true);
  } finally {
    app.dispose();
  }
});

it("retries a failed genre read without refreshing the draw or clearing kept tracks", async () => {
  fixture.readGenres
    .mockRejectedValueOnce(Error("Genres indisponibles"))
    .mockResolvedValueOnce(["Jazz"]);
  const app = mount(rows, 4, true);
  try {
    await ready();
    const chosen = view().displayed[0]!;
    view().onToggle(chosen);
    await vi.waitFor(() => expect(view().genreError).toBe("Genres indisponibles"));
    view().onRetryGenres();
    await vi.waitFor(() => expect(view().genreNames).toEqual(["Jazz"]));
    expect(view().genreError).toBe("");
    expect(fixture.read).toHaveBeenCalledTimes(1);
    expect(view().kept.has(chosen.reference)).toBe(true);
  } finally {
    app.dispose();
  }
});

it("synchronizes the library before retrying facets from a different publication", async () => {
  fixture.readGenres
    .mockRejectedValueOnce(new CatalogueFacetPublicationChanged())
    .mockResolvedValueOnce(["Jazz"]);
  const app = mount(rows, 4, true);
  try {
    await ready();
    const first = view().displayed[0]!;
    view().onToggle(first);
    await vi.waitFor(() => expect(view().genreError).toMatch(/catalogue a changé/));
    app.sync.mockImplementationOnce(async () => {
      app.setSnapshot((previous) => ({
        ...previous!,
        catalogueOnDemand: { ...previous!.catalogueOnDemand!, revision: "5" },
      }));
    });
    view().onRetryGenres();
    await vi.waitFor(() => expect(view().genreNames).toEqual(["Jazz"]));
    expect(app.sync).toHaveBeenCalledWith("server");
    expect(fixture.readGenres.mock.calls.at(-1)?.[2].catalogueOnDemand.revision).toBe("5");
    expect(view().kept.has(first.reference)).toBe(true);
  } finally {
    app.dispose();
  }
});

it("samples a neighbouring page when a redraw mostly contains already shown albums", async () => {
  const app = mount(
    Array.from({ length: 112 }, (_, index) => ({
      ...track(String(index)),
      release: index < 100 ? "release:previous" : `release:album-${index}`,
    })),
  );
  try {
    await ready();
    await redraw();
    const albums = new Set(view().displayed.map(({ release }) => release));
    expect(albums.size).toBe(10);
    expect(albums.has("release:previous")).toBe(false);
    expect(fixture.read.mock.calls.map((call) => call[3])).toEqual([0, 50, 100]);
  } finally {
    app.dispose();
  }
});

it("retains the selection when only the other library's policy changes", async () => {
  const app = mount();
  try {
    await ready();
    const first = view().displayed[0]!;
    view().onToggle(first);
    app.setUnrelated("connected");
    await ready();
    expect(view().kept.has(first.reference)).toBe(true);
    app.setActive("changed");
    await ready();
    expect(view().kept.size).toBe(0);
  } finally {
    app.dispose();
  }
});

it("keeps the reordered draft when redrawing and ignores unrelated drop targets", async () => {
  const app = mount();
  try {
    await ready();
    const previous = view().displayed;
    const [first, second, third] = previous;
    for (const track of [first!, second!, third!]) view().onToggle(track);
    view().onMove(third!.reference, first!.reference);
    view().onMove(first!.reference, "track:absent");
    const order = [third!.reference, first!.reference, second!.reference];
    expect([...view().kept.keys()]).toEqual(order);
    await redraw();
    expect([...view().kept.keys()]).toEqual(order);
    expect(shown().some((reference) => order.includes(reference))).toBe(false);
    expect(view().displayed).toHaveLength(10);
    expect(view().displayed.slice(3)).toEqual(previous.slice(3));
  } finally {
    app.dispose();
  }
});

it("looks past a short page to fill all vacancies without replacing unchosen cards", async () => {
  const app = mount(rows.slice(0, 51));
  try {
    await ready();
    const before = view().displayed;
    view().onToggle(before[1]!);
    view().onToggle(before[5]!);
    await redraw();
    expect(view().displayed).toHaveLength(10);
    expect(fixture.read.mock.calls.map((call) => call[3])).toEqual([0, 50]);
    for (const [index, track] of before.entries()) {
      if (index === 1 || index === 5) {
        expect(before).not.toContain(view().displayed[index]);
      } else {
        expect(view().displayed[index]).toBe(track);
      }
    }
  } finally {
    app.dispose();
  }
});

it("clears kept cards on redraw even when the remaining matches already appear", async () => {
  const app = mount(rows.slice(0, 3));
  try {
    await ready();
    const [first, second, third] = view().displayed;
    view().onToggle(first!);
    view().onToggle(second!);
    expect(view().canRedraw).toBe(true);
    await redraw();
    expect(view().displayed).toEqual([third]);
    expect([...view().kept.values()]).toEqual([first, second]);

    view().onToggle(third!);
    await redraw();
    expect(view().displayed).toEqual([]);
    expect(view().total).toBe(3);
    expect(view().canRedraw).toBe(false);

    view().onToggle(second!);
    expect(view().canRedraw).toBe(true);
    await redraw();
    expect(view().displayed).toEqual([second]);
    expect([...view().kept.values()]).toEqual([first, third]);
  } finally {
    app.dispose();
  }
});

it.each(["onRetry", "onRedraw"] as const)(
  "restarts a changed catalogue through %s",
  async (action) => {
    const app = mount(rows, 4);
    try {
      await ready();
      const chosen = view().displayed[0]!;
      view().onToggle(chosen);
      fixture.read.mockImplementation(async (_source, _owner, _expression, offset: number) => ({
        items: rows.slice(offset, offset + 50),
        total: rows.length,
        scannedAt: 5,
        revision: "5",
      }));
      await redraw();
      expect(view().error).toMatch(/sélection a changé/);
      app.sync.mockImplementationOnce(async () => {
        app.setSnapshot({ scannedAt: 5, albums: [] });
      });
      view()[action]();
      await ready();
      expect(app.sync).toHaveBeenCalledWith("server");
      expect(fixture.read.mock.calls.map((call) => call[3])).toEqual([0, 50, 0]);
      expect(view().error).toBe("");
      expect(view().kept.has(chosen.reference)).toBe(true);
      expect(shown()).not.toContain(chosen.reference);
    } finally {
      app.dispose();
    }
  },
);

it("reuses a track removed from the draft while a later redraw page is loading", async () => {
  const app = mount();
  try {
    await ready();
    const survivor = view().displayed[0]!;
    const released = rows[50]!;
    view().onTarget(110);
    for (const track of rows) {
      if (track !== survivor) view().onToggle(track);
    }

    let finishPage!: () => void;
    const pending = new Promise<void>((resolve) => {
      finishPage = resolve;
    });
    fixture.read.mockImplementation(async (_source, _owner, _expression, offset: number) => {
      if (offset === 100) await pending;
      return {
        items: rows.slice(offset, offset + 50),
        total: rows.length,
        scannedAt: 4,
        revision: "4",
      };
    });
    view().onRedraw();
    await vi.waitFor(() => expect(fixture.read.mock.calls.at(-1)?.[3]).toBe(100));
    view().onToggle(released);
    finishPage();
    await ready();
    expect(new Set(shown())).toEqual(new Set([survivor.reference, released.reference]));
    expect(view().kept.has(released.reference)).toBe(false);
  } finally {
    app.dispose();
  }
});

it("synchronizes a stale catalogue when retrying the first preview", async () => {
  const app = mount(rows, 3);
  try {
    await vi.waitFor(() => expect(view().error).toMatch(/catalogue a changé/));
    app.sync.mockImplementationOnce(async () => {
      app.setSnapshot({ scannedAt: 4, albums: [] });
    });
    view().onRetry();
    await vi.waitFor(() => expect(app.sync).toHaveBeenCalledWith("server"));
    await ready();
    expect(view().error).toBe("");
  } finally {
    app.dispose();
  }
});

it("disables redraw after a partial refill uses every unkept result", async () => {
  const app = mount(rows.slice(0, 51));
  try {
    await ready();
    const survivor = view().displayed[3]!;
    view().onTarget(60);
    const chosen = rows.slice(0, 50).filter(({ reference }) => reference !== survivor.reference);
    for (const track of chosen) view().onToggle(track);
    await redraw();
    expect(new Set(shown())).toEqual(new Set([survivor.reference, "track:50"]));
    expect(view().canRedraw).toBe(false);
    const removed = chosen[0]!;
    view().onToggle(removed);
    expect(view().canRedraw).toBe(true);
    await redraw();
    expect(shown()).toContain(removed.reference);
  } finally {
    app.dispose();
  }
});

it("disables redraw after a complete refill uses exactly ten unkept results", async () => {
  const album = rows.slice(0, 51).map((track) => ({ ...track, release: "release:shared" }));
  const app = mount(album);
  try {
    await ready();
    const retained = new Set(shown().slice(1));
    view().onTarget(60);
    for (const track of album.slice(0, 50))
      if (!retained.has(track.reference)) view().onToggle(track);
    await redraw();
    expect(new Set(shown())).toEqual(new Set([...retained, "track:50"]));
    expect(view().canRedraw).toBe(false);
  } finally {
    app.dispose();
  }
});

it("rejects a later page from different private results even if the total is unchanged", async () => {
  const app = mount();
  try {
    fixture.read.mockImplementation(async (_source, _owner, _expression, offset: number) => ({
      items: rows.slice(offset, offset + 50),
      total: rows.length,
      scannedAt: 4,
      resultRevision: offset ? "2222222222222222" : "1111111111111111",
    }));
    view().onGenre("Jazz");
    await ready();
    const before = shown();
    view().onToggle(view().displayed[0]!);
    await redraw();
    expect(view().error).toMatch(/sélection a changé/);
    expect(shown()).toEqual(before);
    fixture.read.mockImplementation(async (_source, _owner, _expression, offset: number) => ({
      items: rows.slice(offset, offset + 50),
      total: rows.length,
      scannedAt: 4,
      resultRevision: "2222222222222222",
    }));
    view().onRetry();
    await ready();
    await redraw();
    expect(view().error).toBe("");
    expect(view().kept.size).toBe(1);
    expect(app.sync).not.toHaveBeenCalled();
  } finally {
    app.dispose();
  }
});

it("skips a page containing no new suggestions in a redraw", async () => {
  const app = mount();
  try {
    await ready();
    await redraw();
    await redraw();
    const last = view().displayed.find((track) => track.reference === "track:100")!;
    expect(last).toBeDefined();
    view().onToggle(last);
    await redraw();
    await redraw();
    const before = new Set(shown());
    await redraw();
    expect(shown().some((reference) => !before.has(reference))).toBe(true);
    expect(view().kept.has(last.reference)).toBe(true);
  } finally {
    app.dispose();
  }
});

it("stops advertising new draws after every track in a paged result is kept", async () => {
  const app = mount(rows.slice(0, 51));
  try {
    await ready();
    view().onTarget(60);
    for (let attempt = 0; attempt < 30 && view().kept.size < 51; attempt++) {
      for (const track of view().displayed)
        if (!view().kept.has(track.reference)) view().onToggle(track);
      if (view().kept.size < 51) await redraw();
    }
    expect(view().kept.size).toBe(51);
    if (view().canRedraw) await redraw();
    expect(view().canRedraw).toBe(false);
    const [first, second] = view().kept.keys();
    view().onMove(second!, first);
    expect(view().kept.keys().next().value).toBe(second);
    expect(view().canRedraw).toBe(false);
  } finally {
    app.dispose();
  }
});

it("keeps the selection saveable when a long track reference would exceed the freeze rule limit", async () => {
  const app = mount(["a", "b", "c"].map((id) => track(id.repeat(3500))));
  try {
    await ready();
    const options = view().displayed;
    options.forEach((track) => view().onToggle(track));
    expect(view().kept.size).toBe(2);
    expect(view().status).toMatch(/trop longue/);
  } finally {
    app.dispose();
  }
});
