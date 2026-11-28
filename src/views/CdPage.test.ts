import { createRoot } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { CdPage } from "./CdPage";

const fixture = vi.hoisted(() => ({
  scan: vi.fn(),
  eject: vi.fn(),
  header: vi.fn(),
  content: vi.fn(),
  clear: vi.fn(),
  target: vi.fn(),
}));
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  delegateEvents: () => {},
  template: () => () => ({}),
  insert: () => {},
}));
vi.mock("../platform/desktop", () => ({
  isNative: () => true,
  scanCd: fixture.scan,
  ejectCd: fixture.eject,
  identifyCd: vi.fn(),
  openCdImage: vi.fn(),
}));
vi.mock("../library/context", () => ({
  useLibrary: () => ({
    dvd: { selection: () => undefined },
    player: {
      setDiscTarget: fixture.target,
      state: () => ({ status: "idle", queue_id: 1, reference: "" }),
      isCd: () => false,
      busy: () => false,
      canStart: () => true,
      clearQueue: fixture.clear,
    },
  }),
}));
vi.mock("../components/ActionButton", () => ({ ActionButton: () => null }));
vi.mock("../components/CdHeader", () => ({ CdHeader: fixture.header }));
vi.mock("../components/CdContent", () => ({ CdContent: fixture.content }));

const image = {
  id: "0000000000000001",
  name: "Image",
  image: true,
  error: null,
  disc: {
    token: "0000000000000002",
    tracks: [{ reference: "track:cd/0000000000000002/1", number: 1, duration_ms: 1000 }],
  },
};

afterEach(() => vi.resetAllMocks());

it("uses the confirmed snapshot when a CUE image closes without probing optical drives again", async () => {
  fixture.scan
    .mockResolvedValueOnce({ drives: [image] })
    .mockRejectedValue(new Error("Reader offline"));
  fixture.eject.mockResolvedValue({ drives: [] });

  const dispose = createRoot((end) => {
    CdPage();
    return end;
  });
  try {
    const header = fixture.header.mock.calls[0]![0];
    const content = fixture.content.mock.calls[0]![0];
    await vi.waitFor(() => expect(content.drives).toHaveLength(1));
    header.onEject();
    await vi.waitFor(() => {
      expect(fixture.eject).toHaveBeenCalledExactlyOnceWith(image.id);
      expect(header.ejecting).toBe(false);
      expect(content.drives).toEqual([]);
    });
    expect(fixture.scan).toHaveBeenCalledOnce();
    expect(content.error).toBe("");
  } finally {
    dispose();
  }
});

it("keeps the last confirmed sources when a rescan fails", async () => {
  fixture.scan
    .mockResolvedValueOnce({ drives: [image] })
    .mockRejectedValueOnce(new Error("Reader offline"));
  const dispose = createRoot((end) => {
    CdPage();
    return end;
  });
  try {
    const header = fixture.header.mock.calls[0]![0];
    const content = fixture.content.mock.calls[0]![0];
    await vi.waitFor(() => expect(content.drives).toHaveLength(1));
    await header.onRefresh();
    expect(content.drives).toEqual([image]);
    expect(content.error).toBe("Reader offline");
  } finally {
    dispose();
  }
});
