import { expect, it, vi } from "vitest";
import { WaveformCache } from "./waveform-cache";
const wave = (reference: string) => ({
  reference,
  duration_ms: 1000,
  sample_rate: 8000,
  bucket_frames: 4000,
  peaks: [0.2, 0.8],
});
it("shares pending reads, reuses the next envelope and bounds resident entries", async () => {
  const read = vi.fn(async (ref: string) => wave(ref));
  const cache = new WaveformCache(read, 2);
  const a = cache.get("track:a");
  expect(cache.get("track:a")).toBe(a);
  await a;
  await cache.get("track:b");
  await cache.get("track:b");
  expect(read).toHaveBeenCalledTimes(2);
  await cache.get("track:c");
  await cache.get("track:a");
  expect(read).toHaveBeenCalledTimes(4);
});
it("retires pending results and never caches errors as empty envelopes", async () => {
  let finish!: (value: ReturnType<typeof wave>) => void;
  const read = vi.fn(
    () =>
      new Promise<ReturnType<typeof wave>>((resolve) => {
        finish = resolve;
      }),
  );
  const cache = new WaveformCache(read);
  const pending = cache.get("track:a");
  cache.retire();
  finish(wave("track:a"));
  await expect(pending).rejects.toThrow("retired");
  const failing = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(wave("track:a"));
  const retry = new WaveformCache(failing);
  await expect(retry.get("track:a")).rejects.toThrow("offline");
  await retry.get("track:a");
  expect(failing).toHaveBeenCalledTimes(2);
});

it("keeps only one speculative decode while allowing an active read", async () => {
  let finish!: (value: import("./waveform").Waveform) => void;
  const read = vi.fn((reference: string) =>
    reference === "track:next"
      ? new Promise<import("./waveform").Waveform>((resolve) => {
          finish = resolve;
        })
      : Promise.resolve(wave(reference)),
  );
  const cache = new WaveformCache(read);
  cache.prefetch("track:next");
  cache.prefetch("track:later");
  await cache.get("track:active");
  expect(read.mock.calls.map((row) => row[0])).toEqual(["track:next", "track:active"]);
  finish(wave("track:next"));
  await cache.get("track:next");
});
