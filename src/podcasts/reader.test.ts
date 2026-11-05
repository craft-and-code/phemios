import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createPodcastReader } from "./reader";
import { feed } from "./test-fixtures";
import type { Podcast } from "./feed";
it("retires a pending refresh when another subscription is selected", async () => {
  const [selected, select] = createSignal(feed.url);
  let finish!: (value: string) => void;
  const saved = vi.fn((data) => select(data.url)),
    save = vi.fn(async () => true),
    decode = vi.fn(() => feed);
  const state = createRoot((dispose) => ({
    dispose,
    reader: createPodcastReader({
      owner: () => "account-a",
      selected,
      writable: () => true,
      capture: () => ({ current: () => true, save }),
      resolve: async (value) => value,
      read: () =>
        new Promise((done) => {
          finish = done;
        }),
      allowed: () => true,
      saved,
      decode,
    }),
  }));
  const pending = state.reader.load(feed.url, "refresh");
  select("https://example.org/another-feed.xml");
  expect(state.reader.busy()).toBe("");
  finish("xml");
  await pending;
  expect(decode).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  expect(saved).not.toHaveBeenCalled();
  expect(selected()).toBe("https://example.org/another-feed.xml");
  state.dispose();
});

it.each(["stop", "owner", "dispose"])(
  "retires feed work after %s without saving or publishing late errors",
  async (reason) => {
    const [owner, setOwner] = createSignal({});
    let fail!: (error: Error) => void;
    const save = vi.fn(async () => true),
      saved = vi.fn();
    const state = createRoot((dispose) => ({
      dispose,
      reader: createPodcastReader({
        owner,
        selected: () => feed.url,
        writable: () => true,
        capture: () => ({ current: () => true, save }),
        resolve: async (value) => value,
        read: () =>
          new Promise((_done, reject) => {
            fail = reject;
          }),
        allowed: () => true,
        saved,
      }),
    }));
    const pending = state.reader.load(feed.url, "refresh");
    if (reason === "owner") setOwner({});
    else if (reason === "dispose") state.dispose();
    else state.reader.cancel();
    fail(Error("Retired feed unavailable"));
    await pending;
    expect(state.reader.error()).toBe("");
    expect(state.reader.busy()).toBe("");
    expect(saved).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    state.dispose();
  },
);
it("does not confuse an explicit new subscription with a refresh of the selected feed", async () => {
  const [selected, select] = createSignal(feed.url);
  const next = { ...feed, url: "https://example.org/new-feed.xml" };
  let finish!: (xml: string) => void;
  const save = vi.fn(async () => true),
    saved = vi.fn((data) => select(data.url));
  const state = createRoot((dispose) => ({
    dispose,
    reader: createPodcastReader({
      owner: () => "account",
      selected,
      writable: () => true,
      capture: () => ({ current: () => true, save }),
      resolve: async (value) => value,
      read: () =>
        new Promise((done) => {
          finish = done;
        }),
      allowed: () => true,
      saved,
      decode: () => next,
    }),
  }));
  const pending = state.reader.load(next.url);
  select("https://example.org/third-feed.xml");
  expect(state.reader.busy()).toBe("subscribe");
  finish("xml");
  await pending;
  expect(save).toHaveBeenCalledOnce();
  expect(saved).toHaveBeenCalledWith(next);
  expect(selected()).toBe(next.url);
  expect(state.reader.busy()).toBe("");
  state.dispose();
});

it("does not let an old account's failure clear the successor's acquisition", async () => {
  const [owner, setOwner] = createSignal({});
  const replies: Array<{ done: (xml: string) => void; fail: (failure: Error) => void }> = [];
  const save = vi.fn(async () => true),
    saved = vi.fn();
  const state = createRoot((dispose) => ({
    dispose,
    reader: createPodcastReader({
      owner,
      selected: () => feed.url,
      writable: () => true,
      capture: () => ({ current: () => true, save }),
      resolve: async (value) => value,
      read: () => new Promise((done, fail) => replies.push({ done, fail })),
      allowed: () => true,
      saved,
      decode: () => feed,
    }),
  }));
  const old = state.reader.load(feed.url, "refresh");
  setOwner({});
  const fresh = state.reader.load(feed.url, "refresh");
  replies[0]!.fail(Error("Old account failure"));
  await old;
  expect(state.reader.busy()).toBe("refresh");
  expect(state.reader.error()).toBe("");
  expect(saved).not.toHaveBeenCalled();
  replies[1]!.done("xml");
  await fresh;
  expect(state.reader.busy()).toBe("");
  expect(saved).toHaveBeenCalledExactlyOnceWith(feed);
  expect(save).toHaveBeenCalledOnce();
  state.dispose();
});

it.each([false, true])(
  "previews without persisting or capturing an account (writable: %s)",
  async (writable) => {
    const capture = vi.fn(),
      previewed = vi.fn(),
      saved = vi.fn();
    const state = createRoot((dispose) => ({
      dispose,
      reader: createPodcastReader({
        owner: () => "account",
        selected: () => "",
        writable: () => writable,
        capture,
        resolve: async (value) => value,
        read: async () => "xml",
        allowed: () => true,
        saved,
        previewed,
        decode: () => feed,
      }),
    }));
    await state.reader.load(feed.url, "preview");
    expect(previewed).toHaveBeenCalledExactlyOnceWith(feed);
    expect(capture).not.toHaveBeenCalled();
    expect(saved).not.toHaveBeenCalled();
    expect(state.reader.busy()).toBe("");
    state.dispose();
  },
);

it("subscribes to a reviewed preview only after an explicit action, without reacquiring it", async () => {
  const read = vi.fn(async () => "xml"),
    save = vi.fn(async () => true),
    saved = vi.fn(),
    previewed = vi.fn();
  const state = createRoot((dispose) => ({
    dispose,
    reader: createPodcastReader({
      owner: () => "account",
      selected: () => "",
      writable: () => true,
      capture: () => ({ current: () => true, save }),
      resolve: async (value) => value,
      read,
      allowed: () => true,
      saved,
      previewed,
      decode: () => feed,
    }),
  }));
  await state.reader.load(feed.url, "preview");
  expect(save).not.toHaveBeenCalled();
  await state.reader.subscribe(previewed.mock.calls[0]![0]);
  expect(read).toHaveBeenCalledOnce();
  expect(save).toHaveBeenCalledExactlyOnceWith(feed, expect.any(Function));
  expect(saved).toHaveBeenCalledExactlyOnceWith(feed);
  state.dispose();
});

it.each(["owner", "cancel", "dispose"])("retires a preview on %s", async (reason) => {
  const [owner, setOwner] = createSignal({});
  let finish!: (value: string) => void;
  const previewed = vi.fn();
  const state = createRoot((dispose) => ({
    dispose,
    reader: createPodcastReader({
      owner,
      selected: () => "",
      writable: () => false,
      capture: vi.fn(),
      resolve: async (value) => value,
      read: () =>
        new Promise((done) => {
          finish = done;
        }),
      allowed: () => true,
      saved: vi.fn(),
      previewed,
      decode: () => feed,
    }),
  }));
  const pending = state.reader.load(feed.url, "preview");
  if (reason === "owner") setOwner({});
  else if (reason === "cancel") state.reader.cancel();
  else state.dispose();
  finish("xml");
  await pending;
  expect(previewed).not.toHaveBeenCalled();
  expect(state.reader.busy()).toBe("");
  state.dispose();
});

it("refuses preview acquisition when its feed is outside the current parental policy", async () => {
  const read = vi.fn(async () => "xml"),
    previewed = vi.fn(),
    save = vi.fn(async () => true);
  const state = createRoot((dispose) => ({
    dispose,
    reader: createPodcastReader({
      owner: () => "account",
      selected: () => "",
      writable: () => true,
      capture: () => ({ current: () => true, save }),
      resolve: async (value) => value,
      read,
      allowed: () => false,
      saved: vi.fn(),
      previewed,
    }),
  }));
  await state.reader.load(feed.url, "preview");
  expect(read).not.toHaveBeenCalled();
  expect(previewed).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
  expect(state.reader.error()).not.toBe("");
  state.dispose();
});

it("rechecks write permission before subscribing to a reviewed feed", async () => {
  const save = vi.fn(async () => true);
  const state = createRoot((dispose) => ({
    dispose,
    reader: createPodcastReader({
      owner: () => "account",
      selected: () => "",
      writable: () => false,
      capture: () => ({ current: () => true, save }),
      resolve: async (value) => value,
      read: async () => "xml",
      allowed: () => true,
      saved: vi.fn(),
    }),
  }));
  await state.reader.subscribe(feed);
  expect(save).not.toHaveBeenCalled();
  expect(state.reader.busy()).toBe("");
  state.dispose();
});

it.each([false, true])(
  "keeps approved directory artwork when the RSS lacks its own cover (RSS cover: %s)",
  async (hasCover) => {
    const directoryImage = "https://images.example.org/directory.jpg",
      rssImage = "https://images.example.org/rss.jpg";
    const previewed = vi.fn(),
      save = vi.fn(async (_value: Podcast) => true);
    const state = createRoot((dispose) => ({
      dispose,
      reader: createPodcastReader({
        owner: () => "account",
        selected: () => "",
        writable: () => true,
        capture: () => ({ current: () => true, save }),
        resolve: async (value) => value,
        read: async () => "xml",
        allowed: () => true,
        saved: vi.fn(),
        previewed,
        decode: () => (hasCover ? { ...feed, image: rssImage } : feed),
      }),
    }));
    try {
      await state.reader.load(feed.url, "preview", directoryImage);
      const reviewed = previewed.mock.calls[0]![0];
      expect(reviewed.image).toBe(hasCover ? rssImage : directoryImage);
      await state.reader.subscribe(reviewed);
      expect(save.mock.calls[0]![0].image).toBe(reviewed.image);
    } finally {
      state.dispose();
    }
  },
);
it("does not persist unsafe fallback artwork", async () => {
  const previewed = vi.fn(),
    save = vi.fn(async (_value: Podcast) => true);
  const state = createRoot((dispose) => ({
    dispose,
    reader: createPodcastReader({
      owner: () => "account",
      selected: () => "",
      writable: () => true,
      capture: () => ({ current: () => true, save }),
      resolve: async (value) => value,
      read: async () => "xml",
      allowed: () => true,
      saved: vi.fn(),
      previewed,
      decode: () => feed,
    }),
  }));
  try {
    await state.reader.load(feed.url, "preview", "http://127.0.0.1/cover.jpg");
    expect(previewed).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(state.reader.error()).not.toBe("");
  } finally {
    state.dispose();
  }
});

it("does not erase retained artwork when a refreshed RSS omits the image", async () => {
  const save = vi.fn(async (_value: Podcast) => true);
  const state = createRoot((dispose) => ({
    dispose,
    reader: createPodcastReader({
      owner: () => "account",
      selected: () => feed.url,
      writable: () => true,
      capture: () => ({ current: () => true, save }),
      resolve: async (value) => value,
      read: async () => "xml",
      allowed: () => true,
      saved: vi.fn(),
      decode: () => feed,
    }),
  }));
  try {
    await state.reader.load(feed.url, "refresh", "https://images.example.org/retained.jpg");
    expect(save.mock.calls[0]![0].image).toBe("https://images.example.org/retained.jpg");
  } finally {
    state.dispose();
  }
});

it("clears a previous feed failure when its preview or selection is dismissed", async () => {
  const state = createRoot((dispose) => ({
    dispose,
    reader: createPodcastReader({
      owner: () => "account",
      selected: () => feed.url,
      writable: () => true,
      capture: () => ({ current: () => true, save: vi.fn(async () => true) }),
      resolve: async (value) => value,
      read: async () => {
        throw Error("The previous feed is unavailable");
      },
      allowed: () => true,
      saved: vi.fn(),
    }),
  }));
  try {
    await state.reader.load(feed.url, "preview");
    expect(state.reader.error()).toContain("previous feed");
    state.reader.cancel();
    expect(state.reader.error()).toBe("");
    expect(state.reader.busy()).toBe("");
  } finally {
    state.dispose();
  }
});

it("refreshes retained feeds sequentially and preserves their approved artwork", async () => {
  const feeds: Podcast[] = [
    feed,
    { ...feed, url: "https://example.org/second.xml", image: "https://example.org/retained.jpg" },
  ];
  const images = ["https://example.org/new.jpg", feeds[1]!.image];
  const saved = vi.fn(),
    save = vi.fn(async () => true);
  const read = vi.fn(async (url: string) => url);
  const state = createRoot((dispose) => ({
    dispose,
    reader: createPodcastReader({
      owner: () => "account",
      selected: () => feed.url,
      writable: () => true,
      capture: () => ({ current: () => true, save }),
      resolve: async (url) => url,
      read,
      allowed: () => true,
      saved,
      decode: (_xml, url) => ({ ...feed, url, ...(url === feed.url ? { image: images[0]! } : {}) }),
    }),
  }));
  try {
    expect(read).not.toHaveBeenCalled();
    await state.reader.refreshAll(feeds);
    expect(read.mock.calls.map(([url]) => url)).toEqual(feeds.map((row) => row.url));
    expect(save.mock.calls).toHaveLength(2);
    expect(saved.mock.calls.map(([row]) => row.image)).toEqual(images);
    expect(state.reader.error()).toBe("");
  } finally {
    state.dispose();
  }
});
it.each(["cancel", "owner", "dispose"])(
  "stops a subscription refresh batch after %s",
  async (reason) => {
    const [owner, changeOwner] = createSignal({});
    let finish!: (xml: string) => void;
    const read = vi.fn(
      () =>
        new Promise<string>((done) => {
          finish = done;
        }),
    );
    const save = vi.fn(async () => true);
    const state = createRoot((dispose) => ({
      dispose,
      reader: createPodcastReader({
        owner,
        selected: () => feed.url,
        writable: () => true,
        capture: () => ({ current: () => true, save }),
        resolve: async (url) => url,
        read,
        allowed: () => true,
        saved: vi.fn(),
        decode: () => feed,
      }),
    }));
    const pending = state.reader.refreshAll([
      feed,
      { ...feed, url: "https://example.org/second.xml" },
    ]);
    if (reason === "cancel") state.reader.cancel();
    else if (reason === "owner") changeOwner({});
    else state.dispose();
    finish("xml");
    await pending;
    expect(read).toHaveBeenCalledOnce();
    expect(save).not.toHaveBeenCalled();
    expect(state.reader.busy()).toBe("");
    state.dispose();
  },
);
it("retains a refresh batch failure without starting the next publisher request", async () => {
  const read = vi.fn(async () => {
    throw Error("Publisher unavailable");
  });
  const state = createRoot((dispose) => ({
    dispose,
    reader: createPodcastReader({
      owner: () => "account",
      selected: () => feed.url,
      writable: () => true,
      capture: () => ({ current: () => true, save: vi.fn(async () => true) }),
      resolve: async (url) => url,
      read,
      allowed: () => true,
      saved: vi.fn(),
    }),
  }));
  try {
    await state.reader.refreshAll([feed, { ...feed, url: "https://example.org/second.xml" }]);
    expect(read).toHaveBeenCalledOnce();
    expect(state.reader.error()).toContain("Publisher unavailable");
  } finally {
    state.dispose();
  }
});

it("stops a refresh batch if its native publication is refused", async () => {
  const read = vi.fn(async () => "xml");
  const saved = vi.fn();
  const state = createRoot((dispose) => ({
    dispose,
    reader: createPodcastReader({
      owner: () => "account",
      selected: () => feed.url,
      writable: () => true,
      capture: () => ({ current: () => true, save: async () => false }),
      resolve: async (url) => url,
      read,
      allowed: () => true,
      saved,
      decode: () => feed,
    }),
  }));
  try {
    await state.reader.refreshAll([feed, { ...feed, url: "https://example.org/second.xml" }]);
    expect(read).toHaveBeenCalledOnce();
    expect(saved).not.toHaveBeenCalled();
  } finally {
    state.dispose();
  }
});
