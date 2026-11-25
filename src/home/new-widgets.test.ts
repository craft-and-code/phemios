import { describe, it, expect } from "vitest";
import { defaultHomeSettings, parseHomeSettings } from "./settings";
import { latestEpisode, recentSubscriptions } from "../podcasts/latest";
import { randomPageItem } from "./random-selection";
describe("new Home widgets", () => {
  it("keeps new widgets hidden for new and existing accounts and persists the shared random choice", () => {
    const defaults = defaultHomeSettings();
    for (const id of ["randomPlayback", "subscriptions", "recentAlbums"]) {
      expect(defaults.layout.find((row) => row.id === id)?.visible).toBe(false);
      const old = {
        ...defaults,
        layout: defaults.layout.filter(
          (row) => !["randomPlayback", "subscriptions", "recentAlbums"].includes(row.id),
        ),
      };
      expect(parseHomeSettings(old).layout.find((row) => row.id === id)?.visible).toBe(false);
    }
    expect(defaults.randomKind).toBe("album");
    expect(parseHomeSettings({ ...defaults, randomKind: "radio" }).randomKind).toBe("radio");
    expect(() => parseHomeSettings({ ...defaults, randomKind: "unknown" })).toThrow();
  });
  it("plays the newest episode, retaining feed order when dates are missing", () => {
    const episode = (id: string, date: string | null) => ({
      id,
      date,
      title: id,
      url: "https://example.org/a.mp3",
      duration: null,
      summary: "",
    });
    expect(latestEpisode([episode("old", "2024-01-01"), episode("new", "2025-01-01")])?.id).toBe(
      "new",
    );
    expect(latestEpisode([episode("first", null), episode("second", null)])?.id).toBe("first");
    expect(latestEpisode([])).toBeUndefined();
  });
  it("samples the complete paginated selection and refuses changed totals", async () => {
    const requests: number[] = [];
    const read = async (offset: number) => {
      requests.push(offset);
      return {
        total: 113,
        items: Array.from({ length: Math.min(50, 113 - offset) }, (_, i) => offset + i),
      };
    };
    expect(
      await randomPageItem(
        read,
        () => true,
        () => 0.99,
      ),
    ).toBe(111);
    expect(requests).toEqual([0, 100]);
    expect(
      await randomPageItem(
        async () => ({ total: 0, items: [] }),
        () => true,
      ),
    ).toBeUndefined();
    let calls = 0;
    await expect(
      randomPageItem(
        async () => ({ total: ++calls === 1 ? 100 : 99, items: Array(50).fill(0) }),
        () => true,
        () => 0.9,
      ),
    ).rejects.toThrow();
    expect(await randomPageItem(read, () => false)).toBeUndefined();
  });
});

it("shows only the three subscriptions with the newest known episodes", () => {
  const feeds = [2020, 2024, 2022, 2025].map((year) => ({
    url: `https://example.org/${year}`,
    title: String(year),
    author: "",
    episodes: [
      {
        id: String(year),
        title: "Latest",
        url: "https://example.org/audio.mp3",
        date: `${year}-01-01`,
        duration: null,
        summary: "",
      },
    ],
  }));
  expect(recentSubscriptions(feeds).map((row) => row.title)).toEqual(["2025", "2024", "2022"]);
  expect(feeds.map((row) => row.title)).toEqual(["2020", "2024", "2022", "2025"]);
});
