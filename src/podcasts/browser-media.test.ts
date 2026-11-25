import { expect, it, vi } from "vitest";
import { browserPodcastMedia } from "./browser-media";
import { mediaFixture } from "./browser-media.test-fixtures";
it("samples the playing episode and keeps the same clock/voice through pause and resume", async () => {
  const f = mediaFixture();
  const media = browserPodcastMedia({
    audio: f.createAudio,
    context: () => f.context as unknown as AudioContext,
  });
  media.source("https://example.test/episode.mp3");
  const samples = new Float32Array(8);
  expect(media.sample?.(samples)).toBe(false);
  await media.play();
  expect(f.audios[0]?.crossOrigin).toBe("anonymous");
  expect(media.sample?.(samples)).toBe(true);
  expect(samples[0]).toBeCloseTo(0.4);
  media.seek(25);
  f.audios[0]!.onloadedmetadata?.(new Event("loadedmetadata"));
  expect(media.clock?.()).toEqual([25, 90]);
  media.pause();
  expect(media.sample?.(samples)).toBe(false);
  expect(Array.from(samples)).toEqual(Array(8).fill(0));
  await media.play();
  expect(f.audios).toHaveLength(1);
  expect(f.context.createMediaElementSource).toHaveBeenCalledOnce();
  media.release();
  media.release();
  expect(f.source.disconnect).toHaveBeenCalledOnce();
  expect(f.context.close).toHaveBeenCalledOnce();
  expect(media.sample?.(samples)).toBe(false);
});
it("retries a non-CORS episode once without losing its resume position, volume or callbacks", async () => {
  const f = mediaFixture(true),
    changes = vi.fn(),
    times = vi.fn();
  const media = browserPodcastMedia({
    audio: f.createAudio,
    context: () => f.context as unknown as AudioContext,
  });
  media.callbacks(changes, times);
  media.source("https://example.test/episode.mp3");
  media.seek(31);
  media.volume(0.3);
  await media.play();
  expect(f.audios).toHaveLength(2);
  expect(f.audios[1]?.crossOrigin).toBeNull();
  expect(f.audios[1]?.volume).toBe(0.3);
  expect(changes.mock.calls).toEqual([["playing"]]);
  f.audios[1]!.onloadedmetadata?.(new Event("loadedmetadata"));
  expect(media.clock?.()).toEqual([31, 90]);
  expect(times).toHaveBeenLastCalledWith(31, 90);
  expect(media.sample?.(new Float32Array(8))).toBe(false);
  media.pause();
  await media.play();
  expect(f.audios).toHaveLength(2);
  media.release();
});
it("preserves ordinary playback when measurement is unavailable and does not retry playback permission errors", async () => {
  const f = mediaFixture();
  const audio = f.createAudio();
  const context = vi.fn(() => {
    throw Error("No Web Audio");
  });
  const media = browserPodcastMedia({ audio: () => audio, context });
  media.source("https://example.test/episode.mp3");
  await media.play();
  expect(media.sample?.(new Float32Array(8))).toBe(false);
  vi.mocked(audio.play).mockRejectedValueOnce(
    new DOMException("Gesture required", "NotAllowedError"),
  );
  await expect(media.play()).rejects.toThrow("Gesture required");
  expect(f.audios).toHaveLength(1);
  media.release();
});
it("leaves native HLS on its ordinary media path", async () => {
  const f = mediaFixture(),
    context = vi.fn(() => f.context as unknown as AudioContext);
  const media = browserPodcastMedia({ audio: f.createAudio, context });
  media.source("https://example.test/episode.m3u8");
  await media.play();
  expect(context).not.toHaveBeenCalled();
  expect(f.audios[0]?.crossOrigin).toBeNull();
  media.release();
});
