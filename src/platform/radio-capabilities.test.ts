import { invoke } from "@tauri-apps/api/core";
import { expect, it, vi } from "vitest";
import { radioHeadlinesAvailable, readRadioHeadlines, readRadioNowPlaying } from "./desktop";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true, invoke: vi.fn() }));

it("shares the radio capability probe across live metadata and headlines, retrying a failed probe", async () => {
  const track = { title: "Song", source: "icy" };
  const mock = vi.mocked(invoke);
  mock.mockRejectedValueOnce(new Error("bridge warming up")).mockImplementation(async (command) => {
    if (command === "runtime_info")
      return {
        bridgeVersion: 1,
        capabilities: ["radio_current_track", "radio_headlines", "radio_headlines_search"],
      };
    if (command === "radio_current_track") return track;
    if (command === "radio_headlines") return "feed";
    throw new Error(`Unexpected call: ${command}`);
  });
  await expect(readRadioNowPlaying("station")).rejects.toThrow("bridge warming up");
  const results = await Promise.all([
    radioHeadlinesAvailable(),
    readRadioNowPlaying("station"),
    readRadioHeadlines("FR", "fr"),
  ]);
  expect(results).toEqual([true, track, "feed"]);
  expect(await readRadioHeadlines("US", "en", "query")).toBe("feed");
  expect(await readRadioNowPlaying("station")).toEqual(track);
  expect(mock.mock.calls.filter(([command]) => command === "runtime_info")).toHaveLength(2);
});
