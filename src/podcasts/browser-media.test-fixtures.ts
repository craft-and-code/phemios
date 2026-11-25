import { vi } from "vitest";
/** Only media/graph seams are simulated; controller and analyser admission remain real. */
export function mediaFixture(corsFailure = false) {
  const audios: HTMLAudioElement[] = [];
  const analyser = {
    fftSize: 0,
    disconnect: vi.fn<() => void>(),
    getFloatTimeDomainData: vi.fn((target: Float32Array) => target.fill(0.4)),
  };
  const source = { connect: vi.fn<() => void>(), disconnect: vi.fn<() => void>() };
  const context = {
    state: "running",
    destination: {},
    resume: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    createAnalyser: vi.fn(() => analyser),
    createMediaElementSource: vi.fn(() => source),
  };
  const createAudio = () => {
    const fail = corsFailure && audios.length === 0;
    let paused = true;
    const audio = {
      src: "",
      crossOrigin: null,
      preload: "",
      currentTime: 0,
      duration: 90,
      readyState: 0,
      get paused() {
        return paused;
      },
      seeking: false,
      ended: false,
      volume: 1,
      muted: false,
      played: { length: 0, start: () => 0, end: () => 0 },
      onplaying: null,
      onpause: null,
      onwaiting: null,
      onerror: null,
      onended: null,
      ontimeupdate: null,
      onloadedmetadata: null,
      onseeking: null,
      onseeked: null,
      error: fail ? { code: 4 } : null,
      play: vi.fn(async () => {
        if (fail) {
          audio.onerror?.(new Event("error"));
          throw new DOMException("CORS refused", "NotSupportedError");
        }
        paused = false;
        audio.onplaying?.(new Event("playing"));
      }),
      pause: vi.fn(() => {
        paused = true;
      }),
      removeAttribute: vi.fn<() => void>(),
      load: vi.fn<() => void>(),
    } as unknown as HTMLAudioElement;
    audios.push(audio);
    return audio;
  };
  return { audios, createAudio, context, analyser, source };
}
