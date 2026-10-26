import { afterEach, expect, it, vi } from "vitest";
import { parseStatistics } from "../library/statistics";
import { parseCoverage } from "../library/analysis-coverage";
import { demoStatistics } from "./statistics";
import { demoRequest } from "./demo-api";
import { publicText } from "./public-http";
import { emptyWebPrivateData, mutateWebPrivateData, webPrivateKey } from "./private-data";
import { resolveWebPodcast } from "./podcasts";
const owner = {
  server: "https://music.example",
  account: { id: "alice", username: "Alice", role: "user" },
};
const article = {
  language: "en",
  pageId: 1,
  revision: 2,
  title: "Artist",
  text: "Biography",
  retrievedAt: 1,
};
afterEach(() => vi.unstubAllGlobals());
it("derives real demo statistics and missing-analysis coverage, including empty later pages", () => {
  const stats = parseStatistics(demoStatistics(owner.server, 0), 0);
  expect(stats.files).toBe(10);
  expect(stats.bytes).toBeGreaterThan(90 * 1024 * 1024);
  expect(stats.duration_ms).toBeGreaterThan(40 * 60 * 1000);
  expect(stats.by_codec.items.reduce((sum, row) => sum + row.count, 0)).toBe(10);
  expect(stats.by_country.total).toBe(0);
  expect(parseStatistics(demoStatistics(owner.server, 50), 50).by_codec.items).toEqual([]);
  const page = parseCoverage(
    demoRequest("/api/v1/presentation/analysis", {}, "GET", null, owner.server),
    0,
    undefined,
  );
  expect(page.summary).toMatchObject({ files: 10, current: 0, missing: 10 });
});
it("separates server/account namespaces and validates saved copies before changes", () => {
  expect(webPrivateKey(owner)).not.toBe(
    webPrivateKey({ ...owner, server: "https://other.example" }),
  );
  expect(webPrivateKey(owner)).not.toBe(
    webPrivateKey({ ...owner, account: { ...owner.account, id: "bob" } }),
  );
  const data = mutateWebPrivateData(emptyWebPrivateData(), "article_update", "save", article);
  expect(data.articles).toHaveLength(1);
  expect(() =>
    mutateWebPrivateData(data, "article_update", "save", { ...article, text: "" }),
  ).toThrow();
  expect(data.articles).toHaveLength(1);
  expect(
    mutateWebPrivateData(data, "article_update", "remove", { language: "en", pageId: 1 }).articles,
  ).toEqual([]);
});
it("retains only the selected podcast and its own listening marks", () => {
  const feed = {
    url: "https://feeds.example/show.xml",
    title: "Show",
    author: "Author",
    episodes: [],
  };
  const saved = mutateWebPrivateData(emptyWebPrivateData(), "podcast_update", "save", feed);
  const marked = mutateWebPrivateData(saved, "podcast_update", "mark", {
    feed: feed.url,
    id: "one",
  });
  expect(marked.podcasts.episodes).toHaveLength(1);
  const removed = mutateWebPrivateData(marked, "podcast_update", "remove", feed.url);
  expect(removed.podcasts).toEqual({ feeds: [], episodes: [] });
});
it("public fetches omit all credentials, reject unsafe addresses and bound chunked bodies", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response("hello"));
  vi.stubGlobal("fetch", fetcher);
  expect(await publicText("https://feeds.example/rss")).toBe("hello");
  expect(fetcher.mock.calls[0]?.[1]).toMatchObject({
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  for (const address of [
    "http://feeds.example/rss",
    "https://127.0.0.1/rss",
    "https://user:secret@feeds.example/rss",
    "file:///tmp/rss",
  ])
    await expect(publicText(address)).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledOnce();
  fetcher.mockResolvedValue(new Response("toolong"));
  await expect(publicText("https://feeds.example/rss", undefined, 2)).rejects.toThrow(
    "volumineuse",
  );
});
it("aborted reads cannot resolve an Apple share, and conflicting show ids are refused", async () => {
  const abort = new AbortController();
  abort.abort();
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("aborted")));
  await expect(publicText("https://feeds.example/rss", abort.signal)).rejects.toThrow("annulée");
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          results: [{ kind: "podcast", collectionId: 222, feedUrl: "https://feeds.example/show" }],
        }),
      ),
    ),
  );
  await expect(
    resolveWebPodcast(
      "https://podcasts.apple.com/fr/podcast/show/id111",
      new AbortController().signal,
    ),
  ).rejects.toThrow("introuvable");
});

it("keeps demo analysis artist search and title sorting consistent with Aède coverage pages", () => {
  const request = (query: Record<string, string>) =>
    parseCoverage(
      demoRequest("/api/v1/presentation/analysis", query, "GET", null, owner.server),
      0,
      undefined,
    );
  const filtered = request({ q: "Scott Buckley" });
  expect(filtered.total).toBe(7);
  expect(filtered.items.every((row) => row.artist === "artist:web-demo-scott")).toBe(true);
  const asc = request({ sort: "title", direction: "asc" }).items.map((row) => row.title);
  const desc = request({ sort: "title", direction: "desc" }).items.map((row) => row.title);
  expect(asc).toEqual([...asc].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())));
  expect(desc).toEqual([...asc].reverse());
  expect(request({ sort: "missing", direction: "desc" }).items.map((row) => row.title)).toEqual(
    asc,
  );
});
