import { createRoot, createSignal } from "solid-js";
import { beforeEach, expect, it, vi } from "vitest";
import { createArtistReportExport } from "./artist-report-export";
import { reportFixture } from "./artist-report.test-fixtures";
import type { AccountSession, Snapshot } from "./server";
const mocked = vi.hoisted(() => ({
  useLibrary: vi.fn(),
  read: vi.fn(),
  render: vi.fn(),
  download: vi.fn(),
  cached: vi.fn(),
  images: vi.fn(),
  online: vi.fn(),
  missing: vi.fn(),
}));
vi.mock("./artist-report-missing-covers", () => ({
  appendArtistReportMissingCovers: mocked.missing,
}));
vi.mock("./artist-report-images", () => ({ readArtistReportImages: mocked.images }));
vi.mock("./artist-report-online-images", () => ({ readArtistReportOnlineImages: mocked.online }));
vi.mock("./context", () => ({ useLibrary: mocked.useLibrary }));
vi.mock("./artist-report-read", () => ({ readArtistReport: mocked.read }));
vi.mock("./artist-report-render", () => ({ renderArtistReport: mocked.render }));
vi.mock("../platform/desktop", () => ({
  requestAede: vi.fn(),
  downloadArtistPdf: mocked.download,
  readCachedBiography: mocked.cached,
}));
const owner: AccountSession = {
  server: "https://music.example",
  account: { id: "listener", role: "user", username: "Listener" },
  nativeSession: "9",
};
const snapshot: Snapshot = {
  server: owner.server,
  accountId: owner.account.id,
  scannedAt: 42,
  albums: [],
  artists: [],
};
const bytes = new TextEncoder().encode("%PDF-1.7\nfixture\n%%EOF\n");
beforeEach(() => {
  vi.clearAllMocks();
  mocked.read.mockResolvedValue({ ...reportFixture });
  mocked.cached.mockResolvedValue(null);
  mocked.images.mockResolvedValue([]);
  mocked.online.mockResolvedValue([]);
  mocked.download.mockResolvedValue("Downloads/profile.pdf");
});
function harness() {
  const [login, setLogin] = createSignal<AccountSession | undefined>(owner);
  mocked.useLibrary.mockReturnValue({
    demo: false,
    sessionFor: login,
    publicSnapshot: () => snapshot,
    parental: { viewScope: () => "policy" },
  });
  return {
    ...createRoot((dispose) => ({
      model: createArtistReportExport(() => reportFixture.artist),
      dispose,
    })),
    setLogin,
  };
}
it("publishes only through the captured source account after successful rendering", async () => {
  mocked.render.mockResolvedValue(bytes);
  const h = harness();
  try {
    await expect(h.model.export()).resolves.toBe("Downloads/profile.pdf");
    expect(mocked.download).toHaveBeenCalledExactlyOnceWith(
      reportFixture.artist.reference,
      bytes,
      owner,
    );
  } finally {
    h.dispose();
  }
});
it("never publishes a private report after a same-account replacement login", async () => {
  let finish: (value: Uint8Array) => void = () => {};
  mocked.render.mockImplementation(
    () =>
      new Promise<Uint8Array>((resolve) => {
        finish = resolve;
      }),
  );
  const h = harness();
  try {
    const operation = h.model.export();
    await vi.waitFor(() => expect(mocked.render).toHaveBeenCalledOnce());
    const signal = mocked.render.mock.calls[0]![1] as AbortSignal;
    h.setLogin({ ...owner, nativeSession: "10" });
    expect(signal.aborted).toBe(true);
    finish(bytes);
    await expect(operation).rejects.toThrow("compte");
    expect(mocked.download).not.toHaveBeenCalled();
  } finally {
    h.dispose();
  }
});

it("looks up online photos only after an explicit magazine selection", async () => {
  mocked.render.mockResolvedValue(bytes);
  const h = harness();
  try {
    await h.model.export("print", true);
    expect(mocked.online).not.toHaveBeenCalled();
    expect(mocked.images).not.toHaveBeenCalled();
    expect(mocked.missing).not.toHaveBeenCalled();
    await h.model.export("editorial", true);
    expect(mocked.images).toHaveBeenCalledOnce();
    expect(mocked.online).toHaveBeenCalledOnce();
    expect(mocked.render.mock.calls[1]?.[2]).toBe("editorial");
  } finally {
    h.dispose();
  }
});
it("aborts collection and refuses publication if the login changes during online photo retrieval", async () => {
  let finish!: (value: []) => void;
  mocked.online.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const h = harness();
  try {
    const request = h.model.export("studio", true);
    await vi.waitFor(() => expect(mocked.online).toHaveBeenCalledOnce());
    h.setLogin({ ...owner, nativeSession: "replaced" });
    finish([]);
    await expect(request).rejects.toThrow("compte");
    expect(mocked.render).not.toHaveBeenCalled();
    expect(mocked.download).not.toHaveBeenCalled();
  } finally {
    h.dispose();
  }
});

it("reserves the online gallery even when the library already supplies fifteen album covers", async () => {
  mocked.render.mockResolvedValue(bytes);
  mocked.images.mockResolvedValue([
    ...Array.from({ length: 15 }, (_, i) => ({
      reference: `release:${i}`,
      kind: "cover",
      bytes: new Uint8Array([i]),
    })),
    { reference: reportFixture.artist.reference, kind: "portrait", bytes: new Uint8Array([99]) },
  ]);
  mocked.online.mockResolvedValue(
    Array.from({ length: 6 }, (_, i) => ({
      reference: reportFixture.artist.reference,
      kind: "background",
      bytes: new Uint8Array([i + 20]),
      source: `https://commons.wikimedia.org/wiki/File:${i}`,
    })),
  );
  const h = harness();
  try {
    await h.model.export("studio", true);
    const images = mocked.render.mock.calls[0]![3] as { kind: string }[];
    expect(images.filter((image) => image.kind !== "cover")).toHaveLength(6);
    expect(images.filter((image) => image.kind === "cover")).toHaveLength(15);
    expect(mocked.missing).toHaveBeenCalledWith(
      expect.anything(),
      owner,
      expect.any(Function),
      true,
      expect.any(Array),
    );
  } finally {
    h.dispose();
  }
});
