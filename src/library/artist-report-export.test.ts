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
}));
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
