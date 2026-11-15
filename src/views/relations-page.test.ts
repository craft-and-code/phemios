import { createEffect, createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import type { RelationStart } from "../components/RelationStart";
import type { AccountSession, Snapshot } from "../library/server";
import { RelationsPage } from "./RelationsPage";

const fixture = vi.hoisted(() => ({
  request: vi.fn(),
  view: undefined as Parameters<typeof RelationStart>[0] | undefined,
  library: vi.fn(),
}));
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  delegateEvents: () => {},
  template: () => () => ({}),
  insert: (_parent: unknown, value: () => unknown) => {
    if (typeof value === "function") createEffect(() => void value());
  },
}));
vi.mock("../library/context", () => ({ useLibrary: fixture.library }));
vi.mock("../navigation/ViewSession", () => ({
  useViewSession: () => ({ control: () => [() => "summary", () => {}] }),
}));
vi.mock("../platform/desktop", () => ({ requestAede: fixture.request }));
vi.mock("../components/RelationStart", () => ({
  RelationStart: (props: Parameters<typeof RelationStart>[0]) => {
    fixture.view = props;
  },
}));
vi.mock("../components/RelationAnnotationIndex", () => ({
  RelationAnnotationIndex: () => undefined,
}));
vi.mock("../components/Feedback", () => ({ Feedback: () => undefined }));
vi.mock("../components/PageLoader", () => ({ PageLoader: () => undefined }));
vi.mock("../components/RelationExplorerView", () => ({ RelationExplorerView: () => undefined }));

it("suggests SQLite artists on the first visit and drops the links when their session ends", async () => {
  const session: AccountSession = {
    server: "https://sqlite.example",
    account: { id: "listener", username: "listener", role: "user" },
  };
  const snapshot: Snapshot = {
    server: session.server,
    accountId: session.account.id,
    scannedAt: 7,
    artists: [],
    albums: [],
    catalogueOnDemand: { revision: "1", artists: 2, albums: 1, labels: 0, tracks: 1 },
  };
  const [currentSnapshot, setSnapshot] = createSignal(snapshot);
  const [account, setAccount] = createSignal<AccountSession>();
  const [visibility, setVisibility] = createSignal(true);
  fixture.library.mockReturnValue({
    artists: () => [],
    publicSnapshot: (source: string) => (source === "server" ? currentSnapshot() : undefined),
    sessionFor: () => undefined,
    localSession: () => undefined,
    serverSession: account,
    parental: { available: visibility, viewScope: () => String(visibility()) },
  });
  let finish!: (value: unknown) => void;
  fixture.request.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  const dispose = createRoot((dispose) => {
    RelationsPage({ onNavigate: () => {} });
    return dispose;
  });
  const page = {
    scanned_at: 7,
    catalog_revision: "1",
    total: 2,
    offset: 0,
    limit: 8,
    items: [
      { name: "Camille", reference: "artist:camille", genre: "", biography: "", country: null },
      { name: "Noah", reference: "artist:noah", genre: "", biography: "", country: null },
    ],
  };
  try {
    expect(fixture.request).not.toHaveBeenCalled();
    setAccount(session);
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    expect(fixture.request).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/presentation/artists",
      { sort: "name", offset: "0", limit: "8" },
      "GET",
      null,
      "server",
      session,
    );
    finish(page);
    await vi.waitFor(() =>
      expect(fixture.view?.points).toEqual([
        { label: "Camille", href: "#/relations?ref=artist%3Acamille" },
        { label: "Noah", href: "#/relations?ref=artist%3Anoah" },
      ]),
    );
    setSnapshot({ ...snapshot });
    expect(fixture.view?.points).toHaveLength(2);
    expect(fixture.request).toHaveBeenCalledTimes(1);

    setVisibility(false);
    expect(fixture.view?.points).toEqual([]);
    finish = undefined!;
    setVisibility(true);
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    setAccount(undefined);
    finish(page);
    await Promise.resolve();
    await Promise.resolve();
    expect(fixture.view?.points).toEqual([]);
  } finally {
    dispose();
  }
});

it("shares the capability lookup across relation details for one login only", async () => {
  const session: AccountSession = {
    server: "https://relations.example",
    account: { id: "listener", username: "listener", role: "user" },
  };
  const [account, setAccount] = createSignal(session);
  const [reference, setReference] = createSignal("artist:first");
  fixture.library.mockReturnValue({
    artists: () => [],
    publicSnapshot: () => undefined,
    sessionFor: account,
    localSession: () => undefined,
    serverSession: account,
    parental: { available: () => true, viewScope: () => "" },
  });
  fixture.request
    .mockReset()
    .mockImplementation(async (path, { ref }) =>
      path === "/api/v1/status"
        ? { capabilities: ["music_relations_v1"] }
        : { reference: ref, title: ref, items: [], truncated: false },
    );
  const dispose = createRoot((dispose) => {
    RelationsPage({
      get reference() {
        return reference();
      },
      onNavigate: () => {},
    });
    return dispose;
  });
  try {
    const statusCalls = () =>
      fixture.request.mock.calls.filter(([path]) => path === "/api/v1/status");
    await vi.waitFor(() => expect(fixture.request).toHaveBeenCalledTimes(2));
    setReference("artist:second");
    await vi.waitFor(() => expect(fixture.request).toHaveBeenCalledTimes(3));
    expect(statusCalls()).toHaveLength(1);
    setAccount({ ...session });
    await vi.waitFor(() => expect(fixture.request).toHaveBeenCalledTimes(5));
    expect(statusCalls()).toHaveLength(2);
  } finally {
    dispose();
  }
});
