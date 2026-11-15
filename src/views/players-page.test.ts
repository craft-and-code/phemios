import { createRoot } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import type { TransferDestination } from "../components/TransferDestination";
import { PlayersPage } from "./PlayersPage";

const fixture = vi.hoisted(() => ({
  discover: vi.fn(),
  pick: vi.fn(),
  destination: vi.fn<(props: Parameters<typeof TransferDestination>[0]) => undefined>(),
}));
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  delegateEvents: () => {},
  template: () => () => ({}),
  insert: () => {},
}));
vi.mock("../platform/desktop", () => ({
  isNative: () => true,
  discoverPlayers: fixture.discover,
  pickTransferFolder: fixture.pick,
  transferStatus: async () => ({ phase: "idle", running: false }),
}));
vi.mock("../library/context", () => ({
  useLibrary: () => ({
    session: () => undefined,
    localSession: () => undefined,
    serverSession: () => undefined,
  }),
}));
vi.mock("../components/PlayersHeading", () => ({ PlayersHeading: () => undefined }));
vi.mock("../components/RefreshButton", () => ({ RefreshButton: () => undefined }));
vi.mock("../components/QueueAdd", () => ({ QueueAdd: () => undefined }));
vi.mock("../components/Feedback", () => ({ Feedback: () => undefined }));
vi.mock("../components/TransferSelection", () => ({ TransferSelection: () => undefined }));
vi.mock("../components/TransferPanel", () => ({ TransferPanel: () => undefined }));
vi.mock("../components/TransferDestination", () => ({
  TransferDestination: fixture.destination,
}));

afterEach(() => vi.resetAllMocks());

it.each([
  ["mount:1", true],
  ["mount:2", false],
])(
  "uses the granted native token when discovery reports %s at the same path",
  async (id, granted) => {
    const folder = {
      id: "mount:1",
      name: "Exports",
      path: "/Volumes/Exports",
      format: "",
      kind: "folder",
    };
    fixture.discover
      .mockResolvedValueOnce({ volumes: [], warning: "" })
      .mockResolvedValueOnce({ volumes: [{ ...folder, id }], warning: "" });
    fixture.pick.mockResolvedValueOnce(folder);
    const dispose = createRoot((dispose) => {
      PlayersPage();
      return dispose;
    });
    try {
      const destination = fixture.destination.mock.calls[0]![0];
      await vi.waitFor(() => expect(destination.canChoose).toBe(true));
      destination.onChoose();
      await vi.waitFor(() => {
        expect(fixture.discover).toHaveBeenCalledTimes(2);
        expect(destination.choosing).toBe(false);
      });
      expect(destination.selectedIds).toEqual(granted ? [id] : []);
      if (granted) expect(destination.chooseError).toBe("");
      else expect(destination.chooseError).toContain("Dossier de destination indisponible");
    } finally {
      dispose();
    }
  },
);
