import { createEffect, createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import type { AlbumGrid } from "../components/AlbumGrid";
import type { AccountSession, Snapshot } from "../library/server";
import { createViewSession } from "../navigation/view-session";
import { LabelPage } from "./LabelPage";
import { LabelsPage } from "./LabelsPage";

function element() {
  const node = {
    get firstChild() {
      return element();
    },
    get nextSibling() {
      return element();
    },
    classList: { toggle() {} },
    attributes: new Map<string, string>(),
    setAttribute(name: string, value: string) {
      node.attributes.set(name, value);
    },
    removeAttribute(name: string) {
      node.attributes.delete(name);
    },
    $$click: undefined as (() => void) | undefined,
  };
  fixture.elements.push(node);
  return node;
}
const fixture = vi.hoisted(() => ({
  request: vi.fn(),
  library: vi.fn(),
  view: vi.fn(),
  elements: [] as ReturnType<typeof element>[],
  grid: undefined as Parameters<typeof AlbumGrid>[0] | undefined,
  seen: vi.fn(),
  prompt: vi.fn(),
}));
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  delegateEvents: () => {},
  template: () => element,
  effect: createEffect,
  insert: (_parent: unknown, value: () => unknown) => {
    if (typeof value === "function") createEffect(() => void value());
  },
  classList: () => {},
}));
vi.mock("../navigation/ViewSession", () => ({ useViewSession: fixture.view }));
vi.mock("../library/context", () => ({ useLibrary: fixture.library }));
vi.mock("../platform/desktop", () => ({
  requestAede: fixture.request,
  readCachedBiography: vi.fn(),
  readEncyclopediaTitle: vi.fn(),
  downloadEncyclopedia: vi.fn(),
  hasWebServices: () => false,
}));
vi.mock("../components/AlbumGrid", () => ({
  AlbumGrid: (value: typeof fixture.grid) => {
    fixture.grid = value;
  },
}));
vi.mock("../components/AlbumCardView", () => ({
  AlbumCardView: (props: { reference: string }) => {
    createEffect(() => fixture.seen(props.reference));
  },
}));
vi.mock("../components/StickyHeader", () => ({
  StickyHeader: (props: { children: unknown }) => props.children,
}));
vi.mock("../components/LabelAlbumsView", () => ({
  LabelAlbumsView: (props: { children: unknown; ready: boolean }) => {
    createEffect(() => {
      if (props.ready) void props.children;
    });
  },
}));
vi.mock("../components/Icon", () => ({ Icon: () => undefined }));
vi.mock("../components/LabelLogo", () => ({ LabelLogo: () => undefined }));
vi.mock("../components/SourceBadge", () => ({ SourceBadge: () => undefined }));
vi.mock("../components/CoverPlay", () => ({ CoverPlay: () => undefined }));
vi.mock("../components/AnnotationPanel", () => ({ AnnotationPanel: () => undefined }));
vi.mock("../components/CatalogueEvidence", () => ({ CatalogueProvenance: () => undefined }));
vi.mock("../components/PageLoader", () => ({ PageLoader: () => undefined }));
vi.mock("../components/Feedback", () => ({ Feedback: () => undefined }));
vi.mock("../components/LibraryConnectionPrompt", () => ({
  LibraryConnectionPrompt: fixture.prompt,
}));
vi.mock("../components/EmptyState", () => ({ EmptyState: () => undefined }));
vi.mock("../components/RelationsEntry", () => ({ RelationsEntry: () => undefined }));

const session: AccountSession = {
  server: "https://fixture.invalid",
  account: { id: "user", username: "listener", role: "user" },
};
const snapshot: Snapshot = {
  artists: [],
  albums: [],
  server: session.server,
  accountId: session.account.id,
  scannedAt: 1,
  catalogueOnDemand: { artists: 5, albums: 62, labels: 60, tracks: 62, revision: "9" },
};
function library(owner: () => AccountSession) {
  return {
    albums: () => [],
    publicSnapshot: (source: string) => (source === "local" ? snapshot : undefined),
    trackSources: () => [{ source: "local", identity: `${session.server}:${session.account.id}` }],
    localSession: owner,
    sessionFor: owner,
    serverSession: () => undefined,
    parental: { viewScope: () => "" },
    rememberCatalogue: vi.fn(),
    restoringSessions: () => false,
    busy: () => false,
  };
}

it("restarts a filtered Labels browse at the first page and retires a previous same-account session", async () => {
  const [query, setQuery] = createSignal("");
  const [owner, setOwner] = createSignal(session);
  fixture.elements.length = 0;
  fixture.seen.mockClear();

  fixture.library.mockReturnValue(library(owner));
  let completeOld: (() => void) | undefined;
  fixture.request
    .mockReset()
    .mockImplementation(
      async (_path, query: Record<string, string>, _method, _body, _source, login) => {
        const offset = Number(query.offset);
        const name = login && login !== session ? "current" : query.q ? "stale" : String(offset);
        const total = login && login !== session ? 1 : 60;
        const limit = Number(query.limit);
        const result = {
          items: Array.from({ length: Math.min(limit, total - offset) }, (_, index) => ({
            reference: `label:@phemios/local/${name}${index ? `-${index}` : ""}`,
            name,
            release_count: 1,
          })),
          total,
          limit,
          offset,
          scanned_at: 1,
          catalog_revision: "9",
        };
        if (name === "stale")
          await new Promise<void>((resolve) => {
            completeOld = resolve;
          });
        return result;
      },
    );
  const dispose = createRoot((dispose) => {
    fixture.view.mockReturnValue(createViewSession());
    LabelsPage({
      get query() {
        return query();
      },
    });
    return dispose;
  });
  try {
    await vi.waitFor(() => expect(fixture.seen).toHaveBeenCalledWith("label:@phemios/local/0"));
    await vi.waitFor(() => expect(fixture.seen).toHaveBeenCalledWith("label:@phemios/local/50"));
    expect(fixture.request.mock.calls.map((args) => [args[1]?.offset, args[1]?.limit])).toEqual([
      ["0", "50"],
      ["50", "200"],
    ]);
    fixture.request.mockClear();
    setQuery("metal");
    await vi.waitFor(() => expect(completeOld).toBeDefined());
    expect(fixture.request.mock.calls.map((args) => args[1]?.offset)).toEqual(["0"]);
    const nextOwner = { ...session };
    setOwner(nextOwner);
    await vi.waitFor(() =>
      expect(fixture.seen).toHaveBeenCalledWith("label:@phemios/local/current"),
    );
    completeOld?.();
    expect(fixture.request.mock.calls.map((args) => args[1]?.offset)).toEqual(["0", "0"]);
    expect(fixture.request.mock.lastCall?.[5]).toBe(nextOwner);
    await Promise.resolve();
    await Promise.resolve();
    expect(fixture.seen).not.toHaveBeenCalledWith("label:@phemios/local/stale");
  } finally {
    completeOld?.();
    dispose();
  }
});

it("requests visible album covers on a direct label route with a cold SQLite catalogue", async () => {
  const reference = "label:@phemios/local/fixture";
  fixture.grid = undefined;
  fixture.library.mockReturnValue(library(() => session));
  fixture.request
    .mockReset()
    .mockImplementation(async (path: string, query: Record<string, string>) => {
      if (path === "/api/v1/label") {
        expect(query.metadata_only).toBe("true");
        return { reference, name: "Fixture", releases: [] };
      }
      expect(path).toBe("/api/v1/presentation/albums");
      expect(query.label).toBe(reference);
      return {
        offset: 0,
        limit: 50,
        total: 1,
        scanned_at: 1,
        catalog_revision: "9",
        items: [
          {
            reference: "release:@phemios/local/release-one",
            artist: null,
            cover: true,
            tags: [],
            title: "First release",
            track_count: 1,
            year: 2020,
          },
        ],
      };
    });
  const dispose = createRoot((dispose) => {
    LabelPage({
      reference,
      onTitle() {},
      onBiographyGenre() {},
      onBiographyYear() {},
      onBiographyNavigation() {},
      onRetainBiography() {},
    });
    return dispose;
  });
  try {
    await vi.waitFor(() => expect(fixture.request).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(fixture.grid?.albums).toHaveLength(1));
    expect(fixture.grid).toMatchObject({ visibleArtwork: true });
    expect(
      fixture.request.mock.calls.every((args) => args[4] === "local" && args[5] === session),
    ).toBe(true);
  } finally {
    dispose();
  }
});

it("offers shared connection guidance only after session restoration with no catalogue source", async () => {
  const [restoring, setRestoring] = createSignal(true);
  fixture.prompt.mockClear();
  fixture.request.mockClear();
  fixture.library.mockReturnValue({
    ...library(() => session),
    publicSnapshot: () => undefined,
    trackSources: () => [],
    localSession: () => undefined,
    restoringSessions: restoring,
  });
  const dispose = createRoot((dispose) => {
    fixture.view.mockReturnValue(createViewSession());
    LabelsPage({ query: "" });
    return dispose;
  });
  try {
    await Promise.resolve();
    expect(fixture.prompt).not.toHaveBeenCalled();
    setRestoring(false);
    await vi.waitFor(() => expect(fixture.prompt).toHaveBeenCalledOnce());
    expect(fixture.request).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});
