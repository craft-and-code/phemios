import { calendarEvents } from "./calendar-parse";
const worker = self as unknown as {
  onmessage: ((event: MessageEvent<{ text: string; now: number }>) => void) | null;
  postMessage: (value: unknown) => void;
};
worker.onmessage = ({ data }) => {
  try {
    worker.postMessage({ ok: true, value: calendarEvents(data.text, data.now) });
  } catch (error) {
    worker.postMessage({
      ok: false,
      error: error instanceof Error ? error.message : "Calendrier ICS invalide.",
    });
  }
};
