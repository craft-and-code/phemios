import type { SleepTarget } from "./sleep-timer";
/** A bounded serial browser-media fade uses a transient gain, never the saved volume preference. */
export function mediaSleepTarget(port: {
  current: () => boolean;
  gain: (factor: number) => void;
  pause: () => void;
}): SleepTarget {
  return {
    fade: async (duration, signal) => {
      const start = performance.now();
      try {
        while (true) {
          if (signal.aborted || !port.current()) throw new DOMException("Cancelled", "AbortError");
          const factor = Math.max(0, 1 - (performance.now() - start) / duration);
          port.gain(factor);
          if (factor === 0) {
            port.pause();
            return;
          }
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
      } finally {
        if (port.current()) port.gain(1);
      }
    },
  };
}
