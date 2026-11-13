import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createHeadlineRead } from "./headline-read";
import { fetchRadioHeadlines, headlineLanguage } from "./headlines";

it("retires previous-country and disabled reads even if the native call finishes late", async () => {
  const [scope, setScope] = createSignal<string | false>(false);
  let finish!: (value: string[]) => void;
  const old = new Promise<string[]>((resolve) => (finish = resolve));
  const fetch = vi.fn().mockReturnValueOnce(old).mockResolvedValueOnce(["Belgian headline"]);
  const read = createRoot((dispose) => ({
    dispose,
    value: createHeadlineRead(scope, fetch),
  }));
  try {
    expect(fetch).not.toHaveBeenCalled();
    setScope("FR");
    const previousSignal = fetch.mock.calls[0]![1] as AbortSignal;
    setScope("BE");
    expect(previousSignal.aborted).toBe(true);
    await Promise.resolve();
    expect(read.value.value()).toEqual(["Belgian headline"]);
    finish(["Late French headline"]);
    await Promise.resolve();
    expect(read.value.value()).toEqual(["Belgian headline"]);
    setScope(false);
    expect(read.value.value()).toBeUndefined();
  } finally {
    read.dispose();
  }
});

it("chooses the regional language and preserves the French Canadian edition", () => {
  expect(headlineLanguage("DE", "fr")).toBe("de");
  expect(headlineLanguage("CA", "fr")).toBe("fr");
  expect(headlineLanguage("CA", "en")).toBe("en");
  expect(headlineLanguage("TW", "en")).toBe("zh-Hant");
});

it("dispatches only the latest country after an uncancellable native read", async () => {
  const first = new AbortController(),
    second = new AbortController(),
    latest = new AbortController();
  let finish!: (xml: string) => void;
  const wait = new Promise<string>((resolve) => (finish = resolve));
  const read = vi.fn().mockReturnValueOnce(wait).mockResolvedValueOnce("");
  const a = fetchRadioHeadlines("GB", "en", first.signal, read).catch(() => undefined);
  await Promise.resolve();
  expect(read).toHaveBeenCalledWith("GB", "en");
  const b = fetchRadioHeadlines("FR", "fr", second.signal, read).catch(() => undefined);
  const c = fetchRadioHeadlines("CH", "fr", latest.signal, read, "en");
  first.abort();
  second.abort();
  finish("");
  expect(await a).toBeUndefined();
  expect(await b).toBeUndefined();
  expect(await c).toEqual([]);
  expect(read.mock.calls).toEqual([
    ["GB", "en"],
    ["CH", "fr"],
    ["US", "en", '"Switzerland" when:7d'],
  ]);
});

it("searches the selected country in the interface language, then in English if needed", async () => {
  const read = vi.fn().mockResolvedValue("");
  const signal = new AbortController().signal;
  expect(await fetchRadioHeadlines("MG", "mg", signal, read, "fr")).toEqual([]);
  expect(read.mock.calls).toEqual([
    ["MG", "mg"],
    ["FR", "fr", '"Madagascar" when:7d'],
    ["US", "en", '"Madagascar" when:7d'],
  ]);
});

it("searches an unambiguous country query after a regional feed error", async () => {
  const read = vi.fn().mockRejectedValueOnce(new Error("RSS unavailable")).mockResolvedValue("");
  await expect(
    fetchRadioHeadlines("GE", "ka", new AbortController().signal, read, "en"),
  ).rejects.toThrow("RSS unavailable");
  expect(read.mock.calls).toEqual([
    ["GE", "ka"],
    ["US", "en", '("Tbilisi" OR "Georgian government" OR "Republic of Georgia") when:7d'],
  ]);
});

it("retries a temporarily empty country before the ordinary refresh interval", async () => {
  vi.useFakeTimers();
  const [scope, setScope] = createSignal<string | false>(false);
  const fetch = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce(["A new headline"]);
  const read = createRoot((dispose) => ({ dispose, value: createHeadlineRead(scope, fetch) }));
  try {
    setScope("AD");
    await vi.advanceTimersByTimeAsync(0);
    expect(read.value.value()).toEqual([]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(read.value.value()).toEqual(["A new headline"]);
  } finally {
    read.dispose();
    vi.useRealTimers();
  }
});

it("queries the same edition again after an empty response instead of serving a cached miss", async () => {
  const read = vi.fn().mockResolvedValue("");
  const signal = new AbortController().signal;
  await fetchRadioHeadlines("BT", "dz", signal, read, "en");
  read.mockClear();
  await fetchRadioHeadlines("BT", "dz", signal, read, "en");
  expect(read.mock.calls).toEqual([
    ["BT", "dz"],
    ["US", "en", '"Bhutan" when:7d'],
  ]);
});

it("retires an in-flight fallback on a country change and skips the next fallback", async () => {
  const first = new AbortController();
  let finish!: (xml: string) => void;
  const fallback = new Promise<string>((resolve) => (finish = resolve));
  const read = vi
    .fn()
    .mockResolvedValueOnce("")
    .mockReturnValueOnce(fallback)
    .mockResolvedValue("");
  const old = fetchRadioHeadlines("VA", "it", first.signal, read, "fr");
  const rejected = expect(old).rejects.toMatchObject({ name: "AbortError" });
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  first.abort();
  const next = fetchRadioHeadlines("LU", "lb", new AbortController().signal, read, "en");
  finish("");
  await rejected;
  expect(await next).toEqual([]);
  expect(read.mock.calls).toEqual([
    ["VA", "it"],
    ["FR", "fr", '"État de la Cité du Vatican" when:7d'],
    ["LU", "lb"],
    ["US", "en", '"Luxembourg" when:7d'],
  ]);
});

it("refreshes a playing station’s headlines after thirty minutes", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockResolvedValueOnce(["First"]).mockResolvedValueOnce(["Updated"]);
  const read = createRoot((dispose) => ({
    dispose,
    value: createHeadlineRead(
      () => "CA",
      fetch,
      () => true,
    ),
  }));
  try {
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(read.value.value()).toEqual(["First"]);
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(read.value.value()).toEqual(["Updated"]);
  } finally {
    read.dispose();
    vi.useRealTimers();
  }
});
