import { createRoot, getOwner, runWithOwner } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CdPage } from "./CdPage";

const fixture = vi.hoisted(() => ({
  scan: vi.fn(),
  eject: vi.fn(),
  header: vi.fn(),
  content: vi.fn(),
  clear: vi.fn(),
  target: vi.fn(),
  dvdHeader: vi.fn(),
  dvdContent: vi.fn(),
  dvdRefresh: vi.fn(),
  dvdEject: vi.fn(),
  dvdSelection: vi.fn(),
  dvdCancel: vi.fn(),
  dvdMode: vi.fn(),
  dvdShow: vi.fn(),
  dvdStop: vi.fn(),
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
    session: () => undefined,
    source: () => "local",
    dvd: {
      mode: fixture.dvdMode,
      show: fixture.dvdShow,
      sources: () => [],
      sourceId: () => "",
      refreshSources: async () => {},
      choose: async () => {},
      playSource: async () => {},
      closeSource: fixture.dvdEject,
      selection: fixture.dvdSelection,
      busy: () => false,
      reading: () => false,
      playing: () => false,
      opening: () => undefined,
      ejecting: () => false,
      refreshing: () => false,
      error: () => "",
      refresh: fixture.dvdRefresh,
      eject: fixture.dvdEject,
      cancelRefresh: fixture.dvdCancel,
      stop: fixture.dvdStop,
      open: async () => {},
      control: async () => {},
    },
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
vi.mock("../components/DvdHeader", () => ({ DvdHeader: fixture.dvdHeader }));
vi.mock("../components/DvdContent", () => ({ DvdContent: fixture.dvdContent }));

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

beforeEach(() => fixture.dvdMode.mockReturnValue("dvd"));
afterEach(() => vi.resetAllMocks());

function mountPage() {
  let owner: ReturnType<typeof getOwner> = null;
  const dispose = createRoot((end) => {
    owner = getOwner();
    CdPage();
    return end;
  });
  return {
    dispose,
    show: (mode: string) =>
      runWithOwner(owner, () => fixture.header.mock.calls.at(-1)![0].onMode(mode)),
  };
}

it("uses the confirmed snapshot when a CUE image closes without probing optical drives again", async () => {
  fixture.scan
    .mockResolvedValueOnce({ drives: [image] })
    .mockRejectedValue(new Error("Reader offline"));
  fixture.eject.mockResolvedValue({ drives: [] });

  const { dispose } = mountPage();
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
  const { dispose } = mountPage();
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

const physical = { id: "0000000000000003", name: "Optical drive", error: null, disc: null };

it("retains the physical drive across CD/DVD modes and ejects it without a DVD grant", async () => {
  fixture.scan.mockResolvedValue({ drives: [physical] });
  fixture.eject.mockResolvedValue({ drives: [physical] });
  const { dispose, show } = mountPage();
  try {
    const cd = fixture.header.mock.calls[0]![0];
    await vi.waitFor(() => expect(cd.drive).toEqual(physical));
    await show("dvd");
    const dvd = fixture.dvdHeader.mock.calls.at(-1)![0];
    expect(dvd.drive).toEqual(physical);
    expect(fixture.scan).toHaveBeenCalledOnce();
    await dvd.onEject();
    expect(fixture.eject).toHaveBeenCalledExactlyOnceWith(physical.id);
    expect(fixture.dvdEject).not.toHaveBeenCalled();
    expect(fixture.scan).toHaveBeenCalledOnce();
  } finally {
    dispose();
  }
});

it("refreshes the shared physical inventory before DVD discovery", async () => {
  fixture.scan.mockResolvedValue({ drives: [physical] });
  const { dispose, show } = mountPage();
  try {
    const cd = fixture.header.mock.calls[0]![0];
    await vi.waitFor(() => expect(cd.drive).toEqual(physical));
    await show("dvd");
    const dvd = fixture.dvdHeader.mock.calls.at(-1)![0];
    await dvd.onRefresh();
    expect(fixture.scan).toHaveBeenCalledTimes(2);
    expect(fixture.dvdRefresh).toHaveBeenCalledOnce();
    expect(fixture.scan.mock.invocationCallOrder[1]).toBeLessThan(
      fixture.dvdRefresh.mock.invocationCallOrder[0]!,
    );
  } finally {
    dispose();
  }
});

it("does not mistake the retained CUE image for the DVD physical drive", async () => {
  fixture.scan.mockResolvedValue({ drives: [image, physical] });
  fixture.eject.mockResolvedValue({ drives: [image, physical] });
  const { dispose, show } = mountPage();
  try {
    const cd = fixture.header.mock.calls[0]![0];
    await vi.waitFor(() => expect(cd.drive).toEqual(image));
    await show("dvd");
    const dvd = fixture.dvdHeader.mock.calls.at(-1)![0];
    expect(fixture.target.mock.calls.at(-1)?.[0]).toBeUndefined();
    await dvd.onEject();
    expect(fixture.eject).toHaveBeenCalledExactlyOnceWith(physical.id);
    expect(fixture.clear).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});

it.each(["cancel", "leave"])(
  "%s during the shared rescan does not launch a later DVD discovery",
  async (action) => {
    let finish!: (value: unknown) => void;
    fixture.scan.mockResolvedValueOnce({ drives: [physical] }).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { dispose, show } = mountPage();
    try {
      const cd = fixture.header.mock.calls[0]![0];
      await vi.waitFor(() => expect(cd.drive).toEqual(physical));
      await show("dvd");
      const dvd = fixture.dvdHeader.mock.calls.at(-1)![0];
      const pending = dvd.onRefresh();
      expect(fixture.scan).toHaveBeenCalledTimes(2);
      if (action === "cancel") dvd.onCancelRefresh();
      else dispose();
      finish({ drives: [physical] });
      await pending;
      expect(fixture.dvdRefresh).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  },
);

it("retires an opened DVD through its exact transport instead of ejecting another physical drive", async () => {
  fixture.dvdSelection.mockReturnValue({ token: "d".repeat(32), media: { status: "paused" } });
  const { dispose } = mountPage();
  try {
    await fixture.dvdHeader.mock.calls[0]![0].onEject();
    expect(fixture.dvdEject).toHaveBeenCalledOnce();
    expect(fixture.eject).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});

it("retains the physical drive and exposes its ejection refusal in the DVD view", async () => {
  fixture.scan.mockResolvedValue({ drives: [physical] });
  fixture.eject.mockRejectedValue(Error("Drive refused ejection"));
  const { dispose, show } = mountPage();
  try {
    const cd = fixture.header.mock.calls[0]![0];
    await vi.waitFor(() => expect(cd.drive).toEqual(physical));
    await show("dvd");
    const dvd = fixture.dvdHeader.mock.calls.at(-1)![0];
    await dvd.onEject();
    expect(dvd.drive).toEqual(physical);
    expect(fixture.dvdContent.mock.calls.at(-1)![0].error).toBe("Drive refused ejection");
    expect(dvd.busy).toBe(false);
  } finally {
    dispose();
  }
});

it("does not turn a CD refresh into DVD discovery after a mode change", async () => {
  let finish!: (value: unknown) => void;
  fixture.scan.mockResolvedValueOnce({ drives: [physical] }).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const { dispose, show } = mountPage();
  try {
    const cd = fixture.header.mock.calls[0]![0];
    await vi.waitFor(() => expect(cd.drive).toEqual(physical));
    const pending = cd.onRefresh();
    await show("dvd");
    finish({ drives: [physical] });
    await pending;
    expect(fixture.dvdRefresh).not.toHaveBeenCalled();
    expect(fixture.dvdHeader.mock.calls.at(-1)![0].drive).toEqual(physical);
  } finally {
    dispose();
  }
});

it("moves between the three disc views and never lends the drive to Blu-ray", async () => {
  fixture.scan.mockResolvedValue({ drives: [physical] });
  const { dispose, show } = mountPage();
  try {
    await vi.waitFor(() => expect(fixture.header.mock.calls[0]![0].drive).toEqual(physical));
    await show("bluray");
    expect(fixture.dvdShow).toHaveBeenLastCalledWith("bluray");
    const header = fixture.dvdHeader.mock.calls.at(-1)![0];
    expect(header.mode).toBe("bluray");
    expect(header.drive).toBeUndefined();
    await header.onEject();
    expect(fixture.eject).not.toHaveBeenCalled();
    await header.onRefresh();
    expect(fixture.dvdRefresh).not.toHaveBeenCalled();
    await header.onMode("dvd");
    expect(fixture.dvdShow).toHaveBeenLastCalledWith("dvd");
    expect(header.mode).toBe("dvd");
    expect(header.drive).toEqual(physical);
    await header.onMode("cd");
    expect(fixture.dvdStop).toHaveBeenCalledOnce();
  } finally {
    dispose();
  }
});

it("returns to the Blu-ray view while its disc is open", () => {
  fixture.dvdSelection.mockReturnValue({ token: "d".repeat(32), media: { status: "playing" } });
  fixture.dvdMode.mockReturnValue("bluray");
  const { dispose } = mountPage();
  try {
    expect(fixture.dvdHeader.mock.calls[0]![0].mode).toBe("bluray");
  } finally {
    dispose();
  }
});
