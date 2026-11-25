import { afterEach, beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({
  mode: "personal",
  owner: {
    nativeSession: "9",
    server: "https://music.example",
    account: { id: "alice", username: "Alice", role: "user" },
  },
  download: vi.fn(() => "Downloads"),
  detail: vi.fn(async () => ({ reference: "artist:fixture", name: "Camille Laurent" })),
  storage: vi.fn(async () => ({ podcasts: { feeds: [], episodes: [] }, articles: [] })),
}));
vi.mock("./runtime", () => ({ webMode: () => state.mode, assertPersonalWeb() {} }));
vi.mock("./files", () => ({ webDownload: state.download, webImportJson: vi.fn() }));
vi.mock("./player", () => ({
  WebPlayer: class {
    stop() {}
  },
}));
vi.mock("./session", () => ({
  WebSession: class {
    current() {
      return state.owner;
    }
    request() {
      return state.detail();
    }
  },
}));
vi.mock("./private-data", async (original) => ({
  ...(await original<typeof import("./private-data")>()),
  webPrivateTransaction: state.storage,
}));
beforeEach(() => {
  state.mode = "personal";
  state.owner = {
    nativeSession: "9",
    server: "https://music.example",
    account: { id: "alice", username: "Alice", role: "user" },
  };
  state.detail
    .mockReset()
    .mockResolvedValue({ reference: "artist:fixture", name: "Camille Laurent" });
  state.download.mockClear();
  state.storage.mockClear();
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("location", { origin: "https://music.example" });
});
afterEach(() => vi.unstubAllGlobals());
it.each(["preferences_export", "statistics_export"])(
  "refuses %s after its captured login retires",
  async (command) => {
    const { webCall } = await import("./bridge");
    await expect(
      webCall(command, {
        session: "8",
        source: "server",
        document: "retired account export",
      }),
    ).rejects.toThrow("Session");
    expect(state.download).not.toHaveBeenCalled();
  },
);
it("reserves a distinct synthetic ticket so a named login cannot write into the demo account", async () => {
  state.mode = "demo";
  const { webCall } = await import("./bridge");
  const demo = await webCall<{ nativeSession: string }>("aede_session", { source: "server" });
  expect(demo.nativeSession).not.toBe("1");
  await expect(webCall("article_state", { source: "server", session: "1" })).rejects.toThrow(
    "Session",
  );
  expect(state.storage).not.toHaveBeenCalled();
});

it("retains current-owner exports and demo storage while refusing conflicting ticket fields", async () => {
  const { webCall } = await import("./bridge");
  await expect(
    webCall("preferences_export", { session: "9", source: "server", document: "current backup" }),
  ).resolves.toBe("Downloads");
  expect(state.download).toHaveBeenCalledExactlyOnceWith(
    "current backup",
    "Sauvegarde-Phemios.json",
    "application/json",
  );
  await expect(
    webCall("preferences_export", { session: "9", expectedSession: "8", document: "conflict" }),
  ).rejects.toThrow("Session");
  state.mode = "demo";
  await expect(webCall("article_state", { source: "server", session: "0" })).resolves.toEqual({
    version: 1,
    articles: [],
  });
  expect(state.storage).toHaveBeenCalledWith(
    expect.stringContaining("web-demo"),
    expect.any(AbortSignal),
    undefined,
  );
});

it("artist PDF downloads preserve MIME and a fresh same-artist catalogue filename", async () => {
  const { webCall } = await import("./bridge");
  await expect(
    webCall("artist_pdf_download", {
      reference: "artist:fixture",
      expectedSession: "9",
      bytes: [...new TextEncoder().encode("%PDF-1.7\nfixture\n%%EOF\n")],
    }),
  ).resolves.toBe("Downloads");
  expect(state.download).toHaveBeenCalledOnce();
  const [blob, name] = state.download.mock.calls[0]! as unknown as [Blob, string];
  expect(blob.type).toBe("application/pdf");
  expect(name).toBe("Fiche-artiste-Camille Laurent.pdf");
});
it("artist PDF downloads refuse a login replaced while reading the confirmed artist name", async () => {
  const { webCall } = await import("./bridge");
  let finish: ((row: { reference: string; name: string }) => void) | undefined;
  state.detail.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const result = webCall("artist_pdf_download", {
    reference: "artist:fixture",
    expectedSession: "9",
    bytes: [...new TextEncoder().encode("%PDF-1.7\nfixture\n%%EOF\n")],
  });
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  state.owner = { ...state.owner, nativeSession: "10" };
  finish!({ reference: "artist:fixture", name: "Camille Laurent" });
  await expect(result).rejects.toThrow("Session");
  expect(state.download).not.toHaveBeenCalled();
});
