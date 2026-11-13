import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createRadioNowPlaying } from "./now-playing";

it("retires late announcements after a station change or stop", async () => {
  let reply!: (title: string) => void;
  const previous = new Promise<string>((resolve) => {
    reply = resolve;
  });
  const read = vi.fn().mockReturnValueOnce(previous).mockResolvedValueOnce("Second artist — Title");
  const [station, setStation] = createSignal<string | undefined>("first");
  const dispose = createRoot((dispose) => {
    const title = createRadioNowPlaying(station, read);
    return { close: dispose, title };
  });
  try {
    expect(read).toHaveBeenCalledWith("first");
    setStation("second");
    await Promise.resolve();
    expect(dispose.title()).toBe("Second artist — Title");
    reply("First artist — Too late");
    await Promise.resolve();
    expect(dispose.title()).toBe("Second artist — Title");
    setStation(undefined);
    expect(dispose.title()).toBeUndefined();
  } finally {
    dispose.close();
  }
});
