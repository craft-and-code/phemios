import { invoke } from "@tauri-apps/api/core";
import { beforeEach, expect, it, vi } from "vitest";
import { presentationApi } from "./desktop";

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: () => true,
  invoke: vi.fn(),
  Channel: class {
    constructor(public onmessage: unknown) {}
  },
}));
beforeEach(() => vi.mocked(invoke).mockReset().mockResolvedValue(undefined));

it.each([false, true])(
  "passes the explicit replacement choice %s to the versioned native command",
  async (replace) => {
    await presentationApi.connect(7, "192.168.1.20:8009", "a".repeat(64), replace);
    expect(invoke).toHaveBeenCalledWith("presentation_connect", {
      version: 1,
      id: 7,
      device: "192.168.1.20:8009",
      pin: "a".repeat(64),
      replace,
      anchor: null,
    });
  },
);

it.each(["audio", "video"] as const)(
  "passes the selected AirPlay content %s to a capable host",
  async (content) => {
    vi.mocked(invoke).mockImplementation(async (command) =>
      command === "runtime_info"
        ? {
            bridgeVersion: 1,
            capabilities: ["macos_presentation_modes_v1", "macos_presentation_independent_v1"],
          }
        : 9,
    );
    expect(await presentationApi.start(true, undefined, () => {}, content)).toBe(9);
    expect(invoke).toHaveBeenCalledWith(
      "presentation_start",
      expect.objectContaining({
        version: 1,
        airplay: true,
        capture: {
          audioOnly: content === "audio",
          playbackOnly: content === "video",
          viewId: null,
        },
      }),
    );
  },
);
it("opts into AAC only for an AirPlay presentation", async () => {
  vi.mocked(invoke).mockImplementation(async (command) =>
    command === "runtime_info"
      ? { bridgeVersion: 1, capabilities: ["macos_presentation_modes_v1"] }
      : 9,
  );
  await presentationApi.start(true, undefined, () => {}, "audio", undefined, true);
  expect(invoke).toHaveBeenLastCalledWith(
    "presentation_start",
    expect.objectContaining({
      airplay: true,
      capture: { audioOnly: true, playbackOnly: false, viewId: null, airplayAac: true },
    }),
  );
  await presentationApi.start(false, "192.168.1.20:8009", () => {}, undefined, undefined, true);
  expect(invoke).toHaveBeenLastCalledWith(
    "presentation_start",
    expect.objectContaining({
      airplay: false,
      capture: { audioOnly: false, playbackOnly: false, viewId: null },
    }),
  );
});
it("refuses audio-only sharing on an old host instead of silently sending its window", async () => {
  vi.mocked(invoke).mockResolvedValue({
    bridgeVersion: 1,
    capabilities: ["macos_presentation_v1"],
  });
  await expect(presentationApi.start(true, undefined, () => {}, "audio")).rejects.toThrow(
    "Mettez à jour Phémios",
  );
  expect(vi.mocked(invoke).mock.calls.map(([command]) => command)).toEqual(["runtime_info"]);
});
