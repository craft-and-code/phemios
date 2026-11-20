import { expect, it, vi } from "vitest";
import { observeVideoLevel } from "./video-level";

it("keeps the audible video on its native clock and retires the silent meter at a seek", async () => {
  const measured: unknown[] = [];
  const gains: Array<{ value: number }> = [];
  const node = () => ({ connect: vi.fn((next: unknown) => next) });
  class MeterAudio {
    src = "";
    paused = true;
    play = vi.fn(async () => {
      this.paused = false;
    });
    pause = vi.fn(() => {
      this.paused = true;
    });
    removeAttribute = vi.fn();
    load = vi.fn();
  }
  class LocalContext {
    state = "running";
    destination = node();
    close = vi.fn(async () => {});
    createAnalyser() {
      return { ...node(), getFloatTimeDomainData: (samples: Float32Array) => samples.fill(0.25) };
    }
    createGain() {
      const gain = { value: 1 };
      gains.push(gain);
      return { ...node(), gain };
    }
    createMediaElementSource(element: unknown) {
      measured.push(element);
      return node();
    }
  }
  vi.stubGlobal("Audio", MeterAudio);
  vi.stubGlobal("AudioContext", LocalContext);
  const video = Object.assign(new EventTarget(), {
    currentSrc: "video:opaque",
    currentTime: 1,
    paused: false,
    ended: false,
    seeking: false,
    volume: 1,
    muted: false,
    playbackRate: 1,
  });
  const close = observeVideoLevel(video as unknown as HTMLVideoElement, () => {}, true);
  try {
    await vi.waitFor(() => expect(measured).toHaveLength(1));
    const first = measured[0] as MeterAudio;
    expect(first).toBeInstanceOf(MeterAudio);
    expect(first.src).toBe("video:opaque#t=1");
    video.seeking = true;
    video.dispatchEvent(new Event("seeking"));
    expect(first.pause).toHaveBeenCalled();
    expect(first.removeAttribute).toHaveBeenCalledWith("src");
    video.currentTime = 12;
    video.seeking = false;
    video.dispatchEvent(new Event("seeked"));
    await vi.waitFor(() => expect(measured).toHaveLength(2));
    expect((measured[1] as MeterAudio).src).toBe("video:opaque#t=12");
    expect(measured).not.toContain(video);
    expect(gains.map((g) => g.value)).toEqual([0, 0]);
  } finally {
    close();
    vi.unstubAllGlobals();
  }
});
