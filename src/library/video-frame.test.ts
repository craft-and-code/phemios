import { afterEach, expect, it, vi } from "vitest";
import { presentVideoFrames } from "./video-frame";

afterEach(() => vi.unstubAllGlobals());

it("paints moving frames when WebKit reports zero frames and withholds animation callbacks, then holds pause and stops offscreen", () => {
  let visibility!: (rows: { isIntersecting: boolean }[]) => void;
  const disconnect = vi.fn();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: typeof visibility) {
        visibility = callback;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  let now = 0;
  const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
  const video = Object.assign(new EventTarget(), {
    currentTime: 1,
    paused: false,
    ended: false,
    readyState: 4,
    HAVE_CURRENT_DATA: 2,
    videoWidth: 640,
    videoHeight: 360,
    getVideoPlaybackQuality: () => ({ totalVideoFrames: 0 }),
    requestVideoFrameCallback: () => 9,
    cancelVideoFrameCallback: vi.fn(),
  });
  const images: number[] = [];
  const canvas = {
    width: 0,
    height: 0,
    style: {},
    getContext: () => ({ drawImage: () => images.push(video.currentTime) }),
  };
  const dispose = presentVideoFrames(
    video as unknown as HTMLVideoElement,
    canvas as unknown as HTMLCanvasElement,
  );
  const update = (time: number) => {
    now += 250;
    video.currentTime = time;
    video.dispatchEvent(new Event("timeupdate"));
  };
  try {
    visibility([{ isIntersecting: true }]);
    update(1.25);
    video.paused = true;
    video.dispatchEvent(new Event("pause"));
    update(1.25);
    video.paused = false;
    video.dispatchEvent(new Event("playing"));
    update(1.5);
    visibility([{ isIntersecting: false }]);
    update(1.75);
    expect(images).toEqual([1, 1.25, 1.25, 1.25, 1.5]);
  } finally {
    dispose();
    clock.mockRestore();
  }
  expect(disconnect).toHaveBeenCalledOnce();
  expect(video.cancelVideoFrameCallback).toHaveBeenCalled();
});
