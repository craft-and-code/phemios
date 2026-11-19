import type { SleepTarget } from "./sleep-timer";
/** A bounded serial browser-media fade uses a transient gain, never the saved volume preference. */
export function mediaSleepTarget(port: {
  current: () => boolean;
  gain: (factor: number, remainingMs?: number) => void;
  pause: () => void;
  playedMs?: () => number;
}): SleepTarget {
  return {
    fade: async (duration, signal) => {
      try {
        const envelope = port.playedMs
          ? {
              current: port.current,
              gain: (factor: number) => port.gain(factor, factor * duration),
            }
          : port;
        await mediaGainFade(duration, signal, envelope, false, port.playedMs);
        port.pause();
      } finally {
        if (port.current()) port.gain(1);
      }
    },
  };
}

/** Apply the same transient envelope in either direction without changing the saved volume. */
export async function mediaGainFade(
  duration: number,
  signal: AbortSignal,
  port: { current: () => boolean; gain: (factor: number) => void },
  fadeIn: boolean,
  now = () => performance.now(),
) {
  const start = now();
  while (true) {
    if (signal.aborted || !port.current()) throw new DOMException("Cancelled", "AbortError");
    const progress = Math.min(1, (now() - start) / duration);
    port.gain(fadeIn ? progress : 1 - progress);
    if (progress === 1) return;
    await new Promise<void>((resolve, reject) => {
      const abort = () => {
        clearTimeout(timer);
        reject(new DOMException("Cancelled", "AbortError"));
      };
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", abort);
        resolve();
      }, 25);
      signal.addEventListener("abort", abort, { once: true });
    });
  }
}
