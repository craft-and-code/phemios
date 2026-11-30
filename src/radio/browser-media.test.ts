import { it, expect, vi } from "vitest";
import { browserRadioMedia } from "./browser-media";
function fixture(fails = false) {
  const audios: HTMLAudioElement[] = [],
    mutedAtPlay: boolean[] = [];
  const analyser = {
    fftSize: 0,
    disconnect: vi.fn(),
    getFloatTimeDomainData: vi.fn((target: Float32Array) => target.fill(0.3)),
  };
  const source = { connect: vi.fn(), disconnect: vi.fn() },
    gain = {
      gain: {
        value: 1,
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        cancelScheduledValues: vi.fn(),
      },
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
  const context = {
    state: "running",
    currentTime: 42,
    destination: {},
    resume: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
    createAnalyser: vi.fn(() => analyser),
    createGain: vi.fn(() => gain),
    createMediaElementSource: vi.fn(() => source),
  };
  const factory = () => {
    const first = !audios.length;
    const audio = {
      src: "",
      preload: "",
      crossOrigin: null,
      played: {
        length: 2,
        start: (index: number) => (index === 0 ? 40 : 80),
        end: (index: number) => (index === 0 ? 41 : 82),
      },
      volume: 0.5,
      muted: false,
      onplaying: null,
      onwaiting: null,
      onerror: null,
      pause: vi.fn(),
      load: vi.fn(),
      removeAttribute: vi.fn(),
      error: first && fails ? { code: 4 } : null,
      play: vi.fn(async () => {
        mutedAtPlay.push(audio.muted);
        if (first && fails) throw new DOMException("CORS refused", "NotSupportedError");
        audio.onplaying?.(new Event("playing"));
      }),
    } as unknown as HTMLAudioElement;
    audios.push(audio);
    return audio;
  };
  return { audios, factory, context, analyser, source, gain, mutedAtPlay };
}
it("inspects the sole CORS radio before its muted output and tears down all nodes on release", async () => {
  const f = fixture(),
    media = browserRadioMedia({
      audio: f.factory,
      context: () => f.context as unknown as AudioContext,
    });
  const playing = vi.fn();
  media.callbacks(playing, vi.fn(), vi.fn());
  media.volume(0);
  media.source("https://radio.example.org/live.mp3");
  await media.play();
  expect(f.audios[0]?.crossOrigin).toBe("anonymous");
  expect(playing).toHaveBeenCalledOnce();
  expect(f.gain.gain.value).toBe(0);
  expect(f.audios[0]?.volume).toBe(1);
  const data = new Float32Array(8);
  expect(media.sample?.(data)).toBe(true);
  expect(data[0]).toBeCloseTo(0.3);
  media.volume(0.4);
  expect(f.gain.gain.value).toBe(0.4);
  media.release();
  expect(media.sample?.(data)).toBe(false);
  expect(data[0]).toBe(0);
  expect(f.source.disconnect).toHaveBeenCalledOnce();
  expect(f.analyser.disconnect).toHaveBeenCalledOnce();
  expect(f.context.close).toHaveBeenCalledOnce();
});
it("keeps refused CORS playback available through one ordinary-media retry without routing that voice", async () => {
  const f = fixture(true),
    media = browserRadioMedia({
      audio: f.factory,
      context: () => f.context as unknown as AudioContext,
    });
  media.callbacks(vi.fn(), vi.fn(), vi.fn());
  media.volume(0.25);
  media.source("https://radio.example.org/live.mp3");
  await media.play();
  expect(f.audios).toHaveLength(2);
  expect(f.audios[1]?.src).toBe("https://radio.example.org/live.mp3");
  expect(f.audios[1]?.crossOrigin).toBeNull();
  expect(f.audios[1]?.volume).toBe(0.25);
  expect(f.context.createMediaElementSource).not.toHaveBeenCalled();
  expect(media.sample?.(new Float32Array(8))).toBe(false);
  media.release();
});
it("leaves native HLS playback untouched instead of attaching a known unsupported WebKit analyser", async () => {
  const f = fixture(),
    factory = vi.fn(() => f.context as unknown as AudioContext),
    media = browserRadioMedia({ audio: f.factory, context: factory });
  media.callbacks(vi.fn(), vi.fn(), vi.fn());
  media.source("https://radio.example.org/live.m3u8?stream=1");
  await media.play();
  expect(f.audios).toHaveLength(1);
  expect(factory).not.toHaveBeenCalled();
  expect(f.audios[0]?.crossOrigin).toBeNull();
  media.release();
});

it("reports passive radio pause and EOF without allowing released elements to revive playback", async () => {
  const f = fixture(),
    inactive = vi.fn();
  const media = browserRadioMedia({ audio: f.factory });
  media.callbacks(vi.fn(), vi.fn(), vi.fn(), inactive);
  media.source("https://radio.example.org/live.mp3");
  await media.play();
  f.audios[0]?.onpause?.(new Event("pause"));
  f.audios[0]?.onended?.(new Event("ended"));
  expect(inactive).toHaveBeenCalledTimes(2);
  media.release();
  expect(f.audios[0]?.onpause).toBeNull();
  expect(f.audios[0]?.onended).toBeNull();
});

it.each(["native HLS", "CORS retry"])(
  "starts %s with the media element explicitly muted",
  async (route) => {
    const f = fixture(route === "CORS retry");
    const media = browserRadioMedia({
      audio: f.factory,
      context: () => f.context as unknown as AudioContext,
    });
    media.volume(0);
    media.source(
      route === "native HLS"
        ? "https://radio.example.org/live.m3u8"
        : "https://radio.example.org/live.mp3",
    );
    await media.play();
    expect(f.mutedAtPlay).toEqual(f.audios.map(() => true));
    const active = f.audios.at(-1)!;
    expect(active.volume).toBe(0);
    media.volume(0.3);
    expect(active.muted).toBe(false);
    expect(active.volume).toBe(0.3);
    media.release();
  },
);

it("keeps an alarm stream on direct media even when HLS is hidden behind its URL", async () => {
  const f = fixture(),
    factory = vi.fn(() => f.context as unknown as AudioContext),
    media = browserRadioMedia({ audio: f.factory, context: factory });
  media.volume(0);
  media.source("https://radio.example.org/listen", true);
  await media.play();
  expect(factory).not.toHaveBeenCalled();
  expect(f.audios[0]?.crossOrigin).toBeNull();
  expect(f.mutedAtPlay).toEqual([true]);
  expect(media.playedMs()).toBe(3000);
  media.volume(0.15);
  expect(f.audios[0]?.volume).toBe(0.15);
  expect(f.audios[0]?.muted).toBe(false);
  media.release();
});

it("fades the audible media when a station plays outside its silent Web Audio graph", async () => {
  const f = fixture();
  f.analyser.getFloatTimeDomainData.mockImplementation((samples) => samples.fill(0));
  const media = browserRadioMedia({
    audio: f.factory,
    context: () => f.context as unknown as AudioContext,
  });
  media.volume(0.8);
  media.source("https://radio.example.org/listen");
  await media.play();
  for (const level of [0.8, 0.6, 0.4, 0.2, 0]) {
    media.volume(level);
    expect(f.audios[0]!.volume).toBeCloseTo(level);
  }
  expect(f.audios[0]!.muted).toBe(true);
  media.release();
});

it.each(["progressive", "HLS", "redirect", "CORS retry"])(
  "continues a %s sleep fade without a single UI timer tick",
  async (route) => {
    const f = fixture(route === "CORS retry");
    if (route === "redirect")
      f.analyser.getFloatTimeDomainData.mockImplementation((samples) => samples.fill(0));
    const media = browserRadioMedia({
      audio: f.factory,
      context: () => f.context as unknown as AudioContext,
    });
    media.volume(0.8);
    media.source(
      route === "HLS" ? "https://radio.example/live.m3u8" : "https://radio.example/live",
    );
    await media.play();
    const audio = f.audios.at(-1)!;
    let played = 12;
    Object.defineProperty(audio, "played", {
      value: { length: 1, start: () => 0, end: () => played },
    });
    media.fadeVolume!(0.8, 10000);
    if (route === "progressive") {
      expect(f.gain.gain.linearRampToValueAtTime).toHaveBeenCalledExactlyOnceWith(0, 52);
      played += 2;
      audio.onwaiting?.(new Event("waiting"));
      expect(f.gain.gain.cancelScheduledValues).toHaveBeenCalledOnce();
      expect(f.gain.gain.value).toBeCloseTo(0.64);
      f.context.currentTime += 4;
      audio.onplaying?.(new Event("playing"));
      expect(f.gain.gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, 54);
    } else {
      for (const volume of [0.6, 0.4, 0.2, 0]) {
        played += 2.5;
        audio.ontimeupdate?.(new Event("timeupdate"));
        expect(audio.volume).toBeCloseTo(volume);
      }
    }
    media.volume(0.7);
    audio.ontimeupdate?.(new Event("timeupdate"));
    expect(route === "progressive" ? f.gain.gain.value : audio.volume).toBeCloseTo(0.7);
    media.release();
    expect(audio.ontimeupdate).toBeNull();
  },
);

it("does not replace a newer radio source when an older Play rejects late", async () => {
  const f = fixture();
  const media = browserRadioMedia({
    audio: f.factory,
    context: () => f.context as unknown as AudioContext,
  });
  let reject!: (reason: Error) => void;
  vi.mocked(f.audios[0]!.play).mockImplementationOnce(
    () =>
      new Promise((_done, fail) => {
        reject = fail;
      }),
  );
  media.source("https://example.test/old.mp3");
  const pending = media.play();
  const rejected = expect(pending).rejects.toThrow("Old codec refusal");
  media.source("https://example.test/new.mp3");
  reject(new DOMException("Old codec refusal", "NotSupportedError"));
  await rejected;
  expect(f.audios).toHaveLength(1);
  expect(f.audios[0]!.src).toBe("https://example.test/new.mp3");
  await media.play();
  expect(f.audios[0]!.play).toHaveBeenCalledTimes(2);
  media.release();
});
