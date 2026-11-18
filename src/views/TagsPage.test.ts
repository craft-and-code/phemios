import { createEffect, createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import type { AccountSession, Snapshot } from "../library/server";
import { TagsPage } from "./TagsPage";

const fixture = vi.hoisted(() => ({
  library: vi.fn(),
  request: vi.fn(),
  notice: vi.fn(),
  loader: vi.fn(),
  empty: vi.fn(),
  card: vi.fn(),
  feedback: vi.fn(),
}));
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  delegateEvents: () => {},
  template: () => () => {
    const node: Record<string, unknown> = {
      classList: { toggle: () => {} },
      style: { setProperty: () => {} },
      addEventListener: () => {},
    };
    node.firstChild = node.nextSibling = node;
    return node;
  },
  setAttribute: () => {},
  insert: (_parent: unknown, value: () => unknown) => {
    if (typeof value === "function") createRoot(() => createEffect(() => void value()));
  },
}));
vi.mock("../library/context", () => ({ useLibrary: fixture.library }));
vi.mock("../navigation/ViewSession", () => ({
  useViewSession: () => ({ control: () => [() => false, () => {}] }),
}));
vi.mock("../platform/desktop", () => ({ requestAede: fixture.request }));
vi.mock("../components/AccountNotice", () => ({
  AccountNotice: (props: { connected: boolean }) => {
    createEffect(() => {
      if (!props.connected) fixture.notice();
    });
  },
}));
vi.mock("../components/PageLoader", () => ({ PageLoader: fixture.loader }));
vi.mock("../components/EmptyState", () => ({ EmptyState: fixture.empty }));
vi.mock("../components/TaggedCardView", () => ({
  TaggedCardView: fixture.card,
  TaggedCardPlaceholder: (props: { children: unknown }) => props.children,
}));
vi.mock("../components/CatalogueArtwork", () => ({ CatalogueArtwork: () => undefined }));
vi.mock("../components/LabelLogo", () => ({ LabelLogo: () => undefined }));
vi.mock("../components/TagsFilters", () => ({ TagsFilters: () => undefined }));
vi.mock("../components/CatalogActions", () => ({ CatalogActions: () => undefined }));
vi.mock("../components/SelectionCollection", () => ({ SelectionCollection: () => undefined }));
vi.mock("../components/CoverPlay", () => ({ CoverPlay: () => undefined }));
vi.mock("../components/PersonalSortSelect", () => ({ PersonalSortSelect: () => undefined }));
vi.mock("../components/Feedback", () => ({ Feedback: fixture.feedback }));
vi.mock("../components/Icon", () => ({ Icon: () => undefined }));
vi.mock("../components/SourceBadge", () => ({ SourceBadge: () => undefined }));
vi.mock("../components/StickyHeader", () => ({ StickyHeader: () => undefined }));

it("shows startup progress before asking a disconnected listener to connect", () => {
  const [restoringSessions, setRestoring] = createSignal(true);
  fixture.library.mockReturnValue({
    restoringSessions,
    annotationStatus: () => ({ pending: false, error: "" }),
    busy: () => false,
    localSession: () => undefined,
    serverSession: () => undefined,
    snapshot: () => undefined,
    publicSnapshot: () => undefined,
    artists: () => [],
    albums: () => [],
    annotations: {},
  });
  const dispose = createRoot((end) => {
    TagsPage({ query: "", selected: [], offset: 0, setOffset: () => {}, onSelect: () => {} });
    return end;
  });
  try {
    expect(fixture.loader).toHaveBeenCalled();
    expect(fixture.notice).not.toHaveBeenCalled();
    expect(fixture.empty).not.toHaveBeenCalled();
    setRestoring(false);
    expect(fixture.notice).toHaveBeenCalledOnce();
    expect(fixture.empty).not.toHaveBeenCalled();
  } finally {
    dispose();
    vi.clearAllMocks();
  }
});

it("requests an unopened tagged SQLite album from its local session using the qualified reference", async () => {
  const owner: AccountSession = {
    server: "https://fixture.invalid",
    account: { id: "local-owner", username: "local-owner", role: "admin" },
  };
  const snapshot: Snapshot = {
    server: owner.server,
    accountId: owner.account.id,
    scannedAt: 42,
    artists: [],
    albums: [],
    catalogueOnDemand: { artists: 2, albums: 15, labels: 1, tracks: 50, revision: "7" },
  };
  const reference = "release:@phemios/local/example-edition";
  fixture.library.mockReturnValue({
    restoringSessions: () => false,
    annotationStatus: () => ({ pending: false, error: "" }),
    busy: () => false,
    localSession: () => owner,
    serverSession: () => undefined,
    sessionFor: (target: string) => (target === reference ? owner : undefined),
    snapshot: () => snapshot,
    publicSnapshot: (source: string) => (source === "local" ? snapshot : undefined),
    artists: () => [],
    albums: () => [],
    annotations: {
      [reference]: { reference, tags: ["Live"], loved: false, note: null, rating: null },
    },
  });
  fixture.request.mockImplementation(async (_path, { ref }) => {
    if (ref !== reference) throw new Error("Connectez-vous à Aède.");
    return {
      scanned_at: 42,
      catalog_revision: "7",
      offset: 0,
      limit: 1,
      total: 1,
      items: [{ reference, artist: null, title: "Tagged edition", year: null, tags: [] }],
    };
  });
  const dispose = createRoot((end) => {
    TagsPage({ query: "", selected: [], offset: 0, setOffset: () => {}, onSelect: () => {} });
    return end;
  });
  try {
    await vi.waitFor(() =>
      expect(fixture.request).toHaveBeenCalledExactlyOnceWith(
        "/api/v1/presentation/albums",
        { ref: reference, offset: "0", limit: "1" },
        "GET",
        null,
        "local",
        owner,
      ),
    );
    await vi.waitFor(() =>
      expect(fixture.card.mock.lastCall?.[0].card).toMatchObject({
        reference,
        label: "Tagged edition",
      }),
    );
  } finally {
    dispose();
    vi.clearAllMocks();
  }
});

it("shows annotation read failures instead of reporting an empty selection", () => {
  const [error, setError] = createSignal("Annotations unavailable");
  fixture.library.mockReturnValue({
    restoringSessions: () => false,
    annotationStatus: (source: string) => ({
      pending: false,
      error: source === "local" ? error() : "",
    }),
    busy: () => false,
    localSession: () => ({}),
    serverSession: () => undefined,
    publicSnapshot: () => undefined,
    artists: () => [],
    albums: () => [],
    annotations: {},
  });
  const dispose = createRoot((end) => {
    TagsPage({ query: "", selected: [], offset: 0, setOffset: () => {}, onSelect: () => {} });
    return end;
  });
  try {
    expect(fixture.feedback.mock.lastCall?.[0].message).toBe("Annotations unavailable");
    expect(fixture.empty).not.toHaveBeenCalled();
    setError("");
    expect(fixture.empty).toHaveBeenCalledOnce();
  } finally {
    dispose();
    vi.clearAllMocks();
  }
});

it("opens the tagged label with only its metadata from an on-demand catalogue", async () => {
  const owner: AccountSession = {
    server: "https://fixture.invalid",
    account: { id: "remote-owner", username: "remote-owner", role: "user" },
  };
  const reference = "label:@phemios/server/fixture-label";
  const snapshot: Snapshot = {
    server: owner.server,
    accountId: owner.account.id,
    scannedAt: 42,
    artists: [],
    albums: [],
    catalogueOnDemand: { artists: 0, albums: 1000, labels: 15, tracks: 10000, revision: "7" },
  };
  fixture.library.mockReturnValue({
    restoringSessions: () => false,
    annotationStatus: () => ({ pending: false, error: "" }),
    busy: () => false,
    localSession: () => undefined,
    serverSession: () => owner,
    sessionFor: () => owner,
    publicSnapshot: () => snapshot,
    artists: () => [],
    albums: () => [],
    annotations: {
      [reference]: { reference, tags: ["Independent"], loved: false, note: null, rating: null },
    },
  });
  fixture.request.mockResolvedValue({ reference, name: "Fixture Label", releases: [], logo: true });
  const dispose = createRoot((end) => {
    TagsPage({ query: "", selected: [], offset: 0, setOffset: () => {}, onSelect: () => {} });
    return end;
  });
  try {
    await vi.waitFor(() =>
      expect(fixture.request).toHaveBeenCalledExactlyOnceWith(
        "/api/v1/label",
        { ref: reference, metadata_only: "true" },
        "GET",
        null,
        "server",
        owner,
      ),
    );
    await vi.waitFor(() =>
      expect(fixture.card.mock.lastCall?.[0].card).toMatchObject({
        reference,
        label: "Fixture Label",
        kind: "label",
        logo: true,
      }),
    );
  } finally {
    dispose();
    vi.clearAllMocks();
  }
});
