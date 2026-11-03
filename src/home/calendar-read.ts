import type { CalendarEvents } from "./calendar-parse";
/** A hostile recurrence cannot block the webview; worker timeout and owner cancellation terminate it. */
export function parseCalendarInWorker(text: string, signal: AbortSignal): Promise<CalendarEvents> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(Error("Lecture du calendrier annulée."));
      return;
    }
    const worker = new Worker(new URL("./calendar-worker.ts", import.meta.url), { type: "module" });
    const end = () => {
      worker.terminate();
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    };
    const abort = () => {
      end();
      reject(Error("Lecture du calendrier annulée."));
    };
    const timer = setTimeout(() => {
      end();
      reject(Error("Ce calendrier dépasse le temps d’analyse autorisé."));
    }, 3000);
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = () => {
      end();
      reject(Error("Analyse du calendrier impossible."));
    };
    worker.onmessage = (event) => {
      end();
      if (event.data.ok) resolve(event.data.value as CalendarEvents);
      else reject(Error(String(event.data.error)));
    };
    worker.postMessage({ text, now: Date.now() });
  });
}
