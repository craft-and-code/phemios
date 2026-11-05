import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createPodcastDirectory, parsePodcastDirectory } from "./directory";
const data = () => ({
  country: "fr",
  term: "",
  skipped: 0,
  items: [
    {
      id: "123",
      title: "A show",
      author: "An author",
      url: "https://podcasts.apple.com/fr/podcast/id123",
      artwork: null,
    },
  ],
});
it("validates bounded directory metadata without accepting a feed or file as a show", () => {
  expect(parsePodcastDirectory(data()).items[0]?.id).toBe("123");
  for (const url of [
    "file:///private/feed",
    "https://podcasts.apple.com/podcast/id999",
    "https://other.example/podcast/id123",
  ]) {
    expect(() =>
      parsePodcastDirectory({ ...data(), items: [{ ...data().items[0], url }] }),
    ).toThrow();
  }
  expect(() =>
    parsePodcastDirectory({ ...data(), items: Array(51).fill(data().items[0]) }),
  ).toThrow();
  expect(() =>
    parsePodcastDirectory({ ...data(), items: [data().items[0], data().items[0]] }),
  ).toThrow();
});
it.each(["owner", "dispose"])(
  "never acquires on navigation and retires late results after %s",
  async (reason) => {
    const [owner, change] = createSignal({});
    let finish!: (data: unknown) => void;
    const read = vi.fn(
      () =>
        new Promise<unknown>((done) => {
          finish = done;
        }),
    );
    const state = createRoot((dispose) => ({
      dispose,
      directory: createPodcastDirectory(owner, read),
    }));
    expect(read).not.toHaveBeenCalled();
    const pending = state.directory.load("fr", "");
    await state.directory.load("fr", "second");
    expect(read).toHaveBeenCalledTimes(1);
    if (reason === "owner") change({});
    else state.dispose();
    finish(data());
    await pending;
    expect(state.directory.data()).toBeUndefined();
    if (reason === "owner") state.dispose();
    await state.directory.load("fr", "");
    expect(read).toHaveBeenCalledTimes(1);
  },
);
it("reports provider failures and supports explicit retry", async () => {
  const read = vi.fn().mockRejectedValueOnce(Error("Provider offline")).mockResolvedValue(data());
  const state = createRoot((dispose) => ({
    dispose,
    directory: createPodcastDirectory(() => "owner", read),
  }));
  await state.directory.load("fr", "");
  expect(state.directory.error()).toBe("Provider offline");
  expect(state.directory.busy()).toBe(false);
  await state.directory.load("fr", "", true);
  expect(state.directory.data()?.items).toHaveLength(1);
  expect(state.directory.error()).toBe("");
  state.dispose();
});

it("keeps the last successful directory visible when a same-query refresh fails", async () => {
  let fail!: (failure: Error) => void;
  const read = vi
    .fn()
    .mockResolvedValueOnce(data())
    .mockImplementationOnce(
      () =>
        new Promise((_done, reject) => {
          fail = reject;
        }),
    );
  const state = createRoot((dispose) => ({
    dispose,
    directory: createPodcastDirectory(() => "owner", read),
  }));
  try {
    await state.directory.load("fr", "");
    const prior = state.directory.data();
    const pending = state.directory.load("fr", "", true);
    expect(state.directory.data()).toBe(prior);
    fail(Error("Provider unavailable"));
    await pending;
    expect(state.directory.data()).toBe(prior);
    expect(state.directory.error()).toBe("Provider unavailable");
    expect(state.directory.busy()).toBe(false);
  } finally {
    state.dispose();
  }
});

it.each([
  ["gb", ""],
  ["fr", "new search"],
])("does not show another query's cached cards after %s/%s fails", async (country, term) => {
  const read = vi
    .fn()
    .mockResolvedValueOnce(data())
    .mockRejectedValueOnce(Error("Provider offline"));
  const state = createRoot((dispose) => ({
    dispose,
    directory: createPodcastDirectory(() => "owner", read),
  }));
  try {
    await state.directory.load("fr", "");
    await state.directory.load(country, term);
    expect(state.directory.data()).toBeUndefined();
    expect(state.directory.error()).toBe("Provider offline");
  } finally {
    state.dispose();
  }
});

it("retains the last search and discovery mode when a page retires without another request", async () => {
  const read = vi.fn(async () => ({ ...data(), country: "gb", term: "science" }));
  const state = createRoot((dispose) => ({
    dispose,
    directory: createPodcastDirectory(() => "owner", read),
  }));
  try {
    state.directory.setDiscover(true);
    await state.directory.load("gb", "science");
    const result = state.directory.data();
    state.directory.cancel();
    expect(state.directory.discover()).toBe(true);
    expect(state.directory.country()).toBe("gb");
    expect(state.directory.term()).toBe("science");
    expect(state.directory.data()).toBe(result);
    expect(state.directory.initialized()).toBe(true);
    expect(read).toHaveBeenCalledOnce();
  } finally {
    state.dispose();
  }
});
it("retires an unfinished search while preserving the last submitted query", async () => {
  let finish!: (value: unknown) => void;
  const state = createRoot((dispose) => ({
    dispose,
    directory: createPodcastDirectory(
      () => "owner",
      () =>
        new Promise((done) => {
          finish = done;
        }),
    ),
  }));
  try {
    const pending = state.directory.load("gb", "science");
    state.directory.cancel();
    finish({ ...data(), country: "gb", term: "science" });
    await pending;
    expect(state.directory.data()).toBeUndefined();
    expect(state.directory.busy()).toBe(false);
    expect(state.directory.term()).toBe("science");
    expect(state.directory.initialized()).toBe(true);
  } finally {
    state.dispose();
  }
});
it("clears search text, mode and retained results when the exact owner changes", async () => {
  const [owner, setOwner] = createSignal({});
  const state = createRoot((dispose) => ({
    dispose,
    directory: createPodcastDirectory(owner, async () => ({ ...data(), term: "private query" })),
  }));
  try {
    state.directory.setDiscover(true);
    await state.directory.load("fr", "private query");
    setOwner({});
    expect(state.directory.term()).toBe("");
    expect(state.directory.discover()).toBe(false);
    expect(state.directory.data()).toBeUndefined();
    expect(state.directory.initialized()).toBe(false);
  } finally {
    state.dispose();
  }
});
