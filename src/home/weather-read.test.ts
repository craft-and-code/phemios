import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createHomeWeatherRead, type HomeWeatherScope } from "./weather-read";
import type { HomeWeather } from "../components/home-dashboard/types";
const value: HomeWeather = {
  location: "Example",
  temperature: "10 °C",
  description: "Clear",
  kind: "clear",
};
const scope = (): HomeWeatherScope => ({
  identity: {},
  language: "fr",
  location: { name: "Example", latitude: 45, longitude: 2 },
});
const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
it("cancels a hidden or retired widget's public fetch and never publishes its delayed result", async () => {
  let dispose!: () => void, finish!: (value: HomeWeather) => void;
  const fetch = vi.fn(
    (_location: unknown, _signal?: AbortSignal) =>
      new Promise<HomeWeather>((resolve) => {
        finish = resolve;
      }),
  );
  const host = createRoot((end) => {
    dispose = end;
    const [input, setInput] = createSignal<HomeWeatherScope | false>(scope());
    return { read: createHomeWeatherRead(input, fetch), setInput };
  });
  try {
    await settle();
    const signal = fetch.mock.calls[0]?.[1];
    expect(signal?.aborted).toBe(false);
    host.setInput(false);
    await settle();
    expect(signal?.aborted).toBe(true);
    finish(value);
    await settle();
    expect(host.read.current()).toBeUndefined();
    expect(host.read.error()).toBe("");
  } finally {
    dispose();
  }
});
it("keeps manual weather refresh within its current owner and disposes the last request", async () => {
  let dispose!: () => void;
  let finish!: (next: HomeWeather) => void;
  const signals: AbortSignal[] = [];
  const fetch = vi.fn((_location: unknown, signal?: AbortSignal) => {
    if (signal) signals.push(signal);
    return signals.length < 3
      ? Promise.resolve(value)
      : new Promise<HomeWeather>((resolve) => {
          finish = resolve;
        });
  });
  const read = createRoot((end) => {
    dispose = end;
    return createHomeWeatherRead(() => scope(), fetch);
  });
  await settle();
  expect(read.current()).toEqual(value);
  await read.refetch();
  expect(fetch).toHaveBeenCalledTimes(2);
  const pending = read.refetch();
  await settle();
  expect(signals.at(-1)?.aborted).toBe(false);
  dispose();
  expect(signals.at(-1)?.aborted).toBe(true);
  finish({ ...value, temperature: "99 °C" });
  await pending;
  expect(read.current()?.temperature).not.toBe("99 °C");
});

it("retains the same city's forecast on a failed refresh and clears it for a new location", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(value).mockRejectedValue(new Error("offline"));
  let dispose!: () => void;
  const { read, setScope } = createRoot((end) => {
    dispose = end;
    const [held, setScope] = createSignal(scope());
    return { read: createHomeWeatherRead(held, fetch), setScope };
  });
  try {
    await settle();
    await read.refetch();
    expect(read.current()).toEqual(value);
    expect(read.error()).toBe("offline");
    setScope(scope());
    await settle();
    expect(read.current()).toBeUndefined();
  } finally {
    dispose();
  }
});
