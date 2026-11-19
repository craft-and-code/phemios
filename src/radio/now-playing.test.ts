import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createRadioNowPlaying, radioTrackTitle, type RadioTrack } from "./now-playing";

it("retires late announcements after a station change or stop", async () => {
  let reply!: (track: RadioTrack) => void;
  const previous = new Promise<RadioTrack>((resolve) => {
    reply = resolve;
  });
  const current: RadioTrack = { artist: "Second artist", title: "Title", source: "azuracast" };
  const read = vi.fn().mockReturnValueOnce(previous).mockResolvedValueOnce(current);
  const [station, setStation] = createSignal<string | undefined>("first");
  const dispose = createRoot((dispose) => {
    const title = createRadioNowPlaying(station, read);
    return { close: dispose, title };
  });
  try {
    expect(read).toHaveBeenCalledWith("first");
    setStation("second");
    await Promise.resolve();
    expect(dispose.title()).toEqual(current);
    reply({ title: "First artist — Too late", source: "icy" });
    await Promise.resolve();
    expect(dispose.title()).toEqual(current);
    setStation(undefined);
    expect(dispose.title()).toBeUndefined();
  } finally {
    dispose.close();
  }
});

it("combines structured fields without rewriting a station’s ICY label", () => {
  expect(radioTrackTitle({ title: "Title", artist: "Artist", source: "azuracast" })).toBe(
    "Artist — Title",
  );
  expect(radioTrackTitle({ title: "Artist - Title", source: "icy" })).toBe("Artist - Title");
});

it("retries an empty initial probe promptly after a station switch", async () => {
  vi.useFakeTimers();
  const track: RadioTrack = { title: "New station’s first track", source: "icy" };
  const read = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(track);
  const { close, current } = createRoot((close) => ({
    close,
    current: createRadioNowPlaying(() => "new-visit", read),
  }));
  try {
    await vi.advanceTimersByTimeAsync(4999);
    expect(current()).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(current()).toEqual(track);
  } finally {
    close();
    vi.useRealTimers();
  }
});

it("keeps the last on-air title during one missing sample and clears it if absence is confirmed", async () => {
  vi.useFakeTimers();
  const track: RadioTrack = { title: "Title", artist: "Example act", source: "azuracast" };
  const read = vi.fn().mockResolvedValueOnce(track).mockResolvedValue(null);
  const { close, current } = createRoot((close) => ({
    close,
    current: createRadioNowPlaying(() => "active-visit", read),
  }));
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(current()).toBe(track);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(read).toHaveBeenCalledTimes(2);
    expect(current()).toBe(track);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(read).toHaveBeenCalledTimes(3);
    expect(current()).toBeUndefined();
  } finally {
    close();
    vi.useRealTimers();
  }
});
