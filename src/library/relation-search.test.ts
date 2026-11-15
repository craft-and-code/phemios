import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import type { SearchOwner } from "./global-search";
import { createRelationSearch } from "./relation-search";

const owners: SearchOwner[] = (["local", "server"] as const).map((source) => ({
  source,
  session: {
    server: "https://" + source + ".example",
    account: { id: source, username: source, role: "user" },
  },
}));

function reply(query: string, reference: string, title: string) {
  const empty = { offset: 0, limit: 4, total: 0, items: [] };
  return {
    q: query,
    kind: "all",
    scanned_at: 1,
    catalog_revision: "1",
    groups: {
      artists: { ...empty, total: 1, items: [{ reference, title, detail: "", release: null }] },
      tracks: empty,
      albums: empty,
      collections: empty,
    },
  };
}

it("shows the fast library while another is pending and retires both when the term changes", async () => {
  vi.useFakeTimers();
  const [policy, setPolicy] = createSignal("before");
  const slow = new Map<string, (value: unknown) => void>();
  const request = vi.fn(async (path, { q }, source) => {
    if (path.endsWith("/status")) return { capabilities: ["global_search_v1"] };
    return source === "local"
      ? reply(q, "artist:@phemios/local/" + q, "Local " + q)
      : new Promise((resolve) => slow.set(q, resolve));
  });
  const run = createRoot((dispose) => ({
    dispose,
    search: createRelationSearch(() => owners, request, policy),
  }));
  const { search } = run;
  try {
    search.setQuery("A");
    await vi.advanceTimersByTimeAsync(200);
    search.setQuery("Al");
    await vi.advanceTimersByTimeAsync(250);
    expect(slow.has("A")).toBe(false);
    expect(search.results().map((item) => item.label)).toEqual(["Local Al · Artiste · Local"]);
    expect(search.loading()).toBe(true);
    search.setQuery("Alex");
    expect(search.results()).toEqual([]);
    slow.get("Al")?.(reply("Al", "artist:old", "Old"));
    await vi.advanceTimersByTimeAsync(250);
    expect(search.results().map((item) => item.label)).toEqual(["Local Alex · Artiste · Local"]);

    const previous = slow.get("Alex");
    setPolicy("after");
    expect(search.results()).toEqual([]);
    previous?.(reply("Alex", "artist:old", "Old"));
    await vi.advanceTimersByTimeAsync(0);
    slow.get("Alex")?.(reply("Alex", "artist:alex", "Alex"));
    await vi.advanceTimersByTimeAsync(0);
    expect(search.results().map((item) => item.label)).toEqual([
      "Local Alex · Artiste · Local",
      "Alex · Artiste · Serveur",
    ]);
  } finally {
    run.dispose();
    vi.useRealTimers();
  }
});

it("preserves the search while opening a relation without requesting from the hidden picker", async () => {
  vi.useFakeTimers();
  const [visible, setVisible] = createSignal(true);
  const request = vi.fn(async (path, { q }) =>
    path.endsWith("/status")
      ? { capabilities: ["global_search_v1"] }
      : reply(q, "artist:@phemios/local/a", "A"),
  );
  const run = createRoot((dispose) => ({
    dispose,
    search: createRelationSearch(
      () => owners.slice(0, 1),
      request,
      () => "",
      visible,
    ),
  }));
  try {
    run.search.setQuery("artist");
    setVisible(false);
    await vi.advanceTimersByTimeAsync(300);
    expect(request).not.toHaveBeenCalled();
    expect(run.search.query()).toBe("artist");
    setVisible(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(run.search.results()).toHaveLength(1);
  } finally {
    run.dispose();
    vi.useRealTimers();
  }
});
