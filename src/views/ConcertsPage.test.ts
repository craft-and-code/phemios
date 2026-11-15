import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { ConcertsPage } from "./ConcertsPage";

const fixture = vi.hoisted(() => ({
  library: vi.fn(),
  configure: vi.fn(),
  search: vi.fn(),
  action: vi.fn(),
  catalogue: vi.fn(),
}));

vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  delegateEvents: () => {},
  template: () => () => {
    const node: Record<string, unknown> = {
      addEventListener: () => {},
    };
    node.firstChild = node.nextSibling = node;
    return node;
  },
  setAttribute: () => {},
  insert: () => {},
}));
vi.mock("../library/context", () => ({ useLibrary: fixture.library }));
vi.mock("../platform/desktop", () => ({
  configureConcerts: fixture.configure,
  searchConcerts: fixture.search,
}));
vi.mock("../library/demand-catalogue", () => ({ createDemandCatalogue: fixture.catalogue }));
vi.mock("../components/StickyHeader", () => ({
  StickyHeader: (props: { children: unknown }) => props.children,
}));
vi.mock("../components/ActionButton", () => ({ ActionButton: fixture.action }));
vi.mock("../components/AccountNotice", () => ({ AccountNotice: () => undefined }));
vi.mock("../components/PageLoader", () => ({ PageLoader: () => undefined }));
vi.mock("../components/Feedback", () => ({ Feedback: () => undefined }));
vi.mock("../components/EmptyState", () => ({ EmptyState: () => undefined }));
vi.mock("../components/ConcertResults", () => ({ ConcertResults: () => undefined }));
vi.mock("../components/SourceBadge", () => ({ SourceBadge: () => undefined }));

function setup(catalogueError = "") {
  const [owner, setOwner] = createSignal({ id: "first" });
  const [readError, setReadError] = createSignal(catalogueError);
  const refetch = vi.fn(() => setReadError(""));
  fixture.library.mockReturnValue({
    session: owner,
    localSession: owner,
    serverSession: () => undefined,
    publicSnapshot: () => undefined,
    parental: { viewScope: () => "unrestricted" },
    artists: () => [{ reference: "artist:fixture", name: "Ensemble" }],
    albums: () => [{ artist: "artist:fixture" }],
  });
  fixture.catalogue.mockReturnValue({
    current: () => undefined,
    pending: () => false,
    error: readError,
    refetch,
  });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
  const dispose = createRoot((end) => {
    ConcertsPage({ query: "" });
    return end;
  });
  return { dispose, setOwner, refetch, action: fixture.action.mock.calls[0]![0] };
}

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it("retires a metered lookup when another account has an artist with the same name", async () => {
  fixture.configure.mockResolvedValue({ ready: true, used: 0, remaining: 1000 });
  let complete!: (value: unknown) => void;
  fixture.search
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    )
    .mockResolvedValueOnce({ source: "JamBase", page: 1, pages: 2, artistId: "known", items: [] });

  const host = setup();
  try {
    await vi.waitFor(() => expect(host.action.disabled).toBe(false));
    host.action.onClick();
    expect(fixture.search).toHaveBeenCalledExactlyOnceWith("Ensemble", 0);
    host.setOwner({ id: "second" });
    complete({ source: "JamBase", page: 0, pages: 2, artistId: "known", items: [] });
    await vi.waitFor(() => expect(host.action.icon).toBe("refresh"));
    expect(fixture.search).toHaveBeenCalledOnce();
    expect(localStorage.setItem).not.toHaveBeenCalled();
  } finally {
    host.dispose();
  }
});

it("does not enumerate the artist catalogue without a JamBase key or retained dates", async () => {
  fixture.configure.mockResolvedValue({ ready: false, used: 0, remaining: 1000 });
  const host = setup();
  try {
    await vi.waitFor(() => expect(fixture.configure).toHaveBeenCalledOnce());
    const options = fixture.catalogue.mock.calls[0]![1];
    expect(options()).toBe(false);
  } finally {
    host.dispose();
  }
});

it("retries the artist catalogue without sending a JamBase request", async () => {
  fixture.configure.mockResolvedValue({ ready: true, used: 0, remaining: 1000 });
  const host = setup("Catalogue indisponible.");
  try {
    await vi.waitFor(() => expect(fixture.configure).toHaveBeenCalledOnce());
    expect(host.action.disabled).toBe(true);
    const retry = fixture.action.mock.calls
      .map(([props]) => props)
      .find((props) => props.children === "Réessayer");
    expect(retry).toBeDefined();
    retry.onClick();
    expect(host.refetch).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(host.action.disabled).toBe(false));
    expect(fixture.search).not.toHaveBeenCalled();
  } finally {
    host.dispose();
  }
});
