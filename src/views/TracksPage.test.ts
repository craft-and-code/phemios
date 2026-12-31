import { createComponent, createEffect, createRoot, createSignal, onCleanup } from "solid-js";
import { expect, it, vi } from "vitest";
import type { Pagination } from "../components/Pagination";
import type { Snapshot } from "../library/server";
import { TracksPage } from "./TracksPage";

function element() {
  return {
    get firstChild() {
      return element();
    },
    setAttribute() {},
    removeAttribute() {},
  };
}
const fixture = vi.hoisted(() => ({
  library: vi.fn(),
  pager: undefined as Parameters<typeof Pagination>[0] | undefined,
  request: vi.fn(),
  feedback: vi.fn(),
  connect: vi.fn(() => undefined),
}));
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  createComponent,
  delegateEvents: () => {},
  template: () => element,
  effect: createEffect,
  insert: (_parent: unknown, value: () => unknown) => {
    if (typeof value === "function") createEffect(() => void value());
  },
}));
vi.mock("../library/context", () => ({ useLibrary: fixture.library }));
vi.mock("../components/TracksHeader", () => ({ TracksHeader: () => undefined }));
vi.mock("../components/LibraryConnectionPrompt", () => ({
  LibraryConnectionPrompt: fixture.connect,
}));
vi.mock("../platform/desktop", () => ({ requestAede: fixture.request }));
vi.mock("../components/Feedback", () => ({
  Feedback: (props: { message?: string; inline?: boolean }) =>
    createEffect(() => {
      if (props.message) fixture.feedback(props.message, props.inline);
    }),
}));
vi.mock("../components/RefreshButton", () => ({ RefreshButton: () => undefined }));
vi.mock("../components/PageLoader", () => ({ PageLoader: () => undefined }));
vi.mock("../components/TrackResults", () => ({ TrackResults: () => undefined }));
vi.mock("../components/Pagination", () => ({
  Pagination: (props: Parameters<typeof Pagination>[0]) => {
    fixture.pager = props;
    onCleanup(() => {
      fixture.pager = undefined;
    });
  },
}));

const indexed: Snapshot = {
  server: "https://fixture.invalid",
  accountId: "listener",
  artists: [],
  albums: [],
  scannedAt: 1,
  tracksOnDemand: true,
  catalogueOnDemand: { artists: 5, albums: 62, labels: 0, tracks: 62, revision: "9" },
};

function mount(snapshot: Snapshot | undefined, online = false) {
  const [offset, setOffset] = createSignal(0);
  const owner = online ? { server: indexed.server, account: { id: indexed.accountId } } : undefined;
  fixture.feedback.mockClear();
  fixture.request.mockClear();
  fixture.connect.mockClear();
  fixture.library.mockReturnValue({
    publicSnapshot: (source: string) => (source === "server" ? snapshot : undefined),
    localSession: () => undefined,
    serverSession: () => owner,
    trackSources: () =>
      owner ? [{ source: "server", identity: owner.server + ":" + owner.account.id }] : [],
    parental: { viewScope: () => "" },
    busy: () => false,
    restoringSessions: () => false,
  });
  return createRoot((dispose) => {
    TracksPage({
      query: "",
      filters: {
        mode: "none",
        years: [1900, 2026],
        alphabet: [0, 26],
        query: "",
        includeUnknownYear: true,
      },
      onFilters: vi.fn(),
      reverse: false,
      onReverse: vi.fn(),
      yearDomain: [1900, 2026],
      size: 50,
      setSize: vi.fn(),
      preferenceError: "",
      get offset() {
        return offset();
      },
      setOffset,
    });
    return dispose;
  });
}
it.each([undefined, indexed])("hides the pager with no readable tracks (%s)", async (snapshot) => {
  const dispose = mount(snapshot);
  try {
    await Promise.resolve();
    expect(fixture.pager).toBeUndefined();
    expect(fixture.request).not.toHaveBeenCalled();
    expect(fixture.connect).toHaveBeenCalledOnce();
  } finally {
    dispose();
  }
});

const tracks = Array.from({ length: 51 }, (_, i) => ({
  reference: "track:" + i,
  title: "Track " + i,
  release: null,
  album_title: null,
  disc_no: null,
  track_no: null,
  album_position: null,
  duration_ms: null,
  analysis_available: false,
  spectrum_available: false,
  analyses: [],
}));

it("keeps the previous page reachable after a later track read fails", async () => {
  fixture.request.mockImplementation(async (path: string, query: { offset?: string }) => {
    if (path === "/api/v1/status") return { capabilities: [] };
    if (query.offset === "50") throw new Error("Page unavailable");
    return {
      offset: 0,
      limit: 50,
      scanned_at: 1,
      total: tracks.length,
      items: tracks.slice(0, 50),
      tracks_revision: "9",
    };
  });
  const dispose = mount(indexed, true);
  try {
    await vi.waitFor(() => expect(fixture.pager?.count).toBe(50));
    fixture.pager!.onOffset(50);
    await vi.waitFor(() => expect(fixture.feedback).toHaveBeenCalledWith("Page unavailable", true));
    expect(fixture.pager?.offset).toBe(50);
    expect(fixture.pager?.busy).toBe(false);
    expect(fixture.pager?.compact).toBe(true);
    fixture.pager!.onOffset(0);
    await vi.waitFor(() => expect(fixture.pager?.count).toBe(50));
    expect(fixture.pager?.offset).toBe(0);
  } finally {
    dispose();
  }
});

it("pages through cached tracks without a session or live requests", async () => {
  const dispose = mount({
    artists: [],
    albums: [],
    scannedAt: 1,
    server: indexed.server,
    accountId: indexed.accountId,
    tracks,
  });
  try {
    await vi.waitFor(() => expect(fixture.pager?.count).toBe(50));
    fixture.pager!.onOffset(50);
    await vi.waitFor(() => expect(fixture.pager?.count).toBe(1));
    expect(fixture.pager?.total).toBe(51);
    expect(fixture.connect).not.toHaveBeenCalled();
    expect(fixture.request).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});
