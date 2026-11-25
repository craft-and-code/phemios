import { t, locale } from "../i18n";
import type { ArtistReportEdition, ArtistReportImage } from "./artist-report-editions";
import type { ArtistReport } from "./artist-report";
/** PDF layout stays off the UI thread and is terminated when its captured owner retires. */
export async function renderArtistReport(
  report: ArtistReport,
  signal: AbortSignal,
  edition: ArtistReportEdition = "print",
  images: readonly ArtistReportImage[] = [],
): Promise<Uint8Array> {
  signal.throwIfAborted();
  const { artistReportNotes } = await import("./artist-report-notes");
  signal.throwIfAborted();
  const document = JSON.stringify({
    ...report,
    noteBlocks: artistReportNotes(report.annotation?.note ?? ""),
  });
  return new Promise((resolve, reject) => {
    if (document.length > 8 * 1024 * 1024) throw Error(t("Fiche artiste trop volumineuse."));
    const worker = new Worker(new URL("./artist-report-worker.ts", import.meta.url), {
      type: "module",
    });
    const end = () => {
      worker.terminate();
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    };
    const abort = () => {
      end();
      reject(Error(t("Export de la fiche artiste annulé.")));
    };
    const timer = setTimeout(() => {
      end();
      reject(Error(t("La génération du PDF a dépassé le délai autorisé.")));
    }, 60000);
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = () => {
      end();
      reject(Error(t("Génération de la fiche PDF impossible.")));
    };
    worker.onmessage = (
      event: MessageEvent<{ ok: boolean; bytes?: Uint8Array; error?: string }>,
    ) => {
      end();
      if (
        event.data.ok &&
        event.data.bytes instanceof Uint8Array &&
        event.data.bytes.byteLength <= 32 * 1024 * 1024
      )
        resolve(event.data.bytes);
      else reject(Error(event.data.error ?? t("Génération de la fiche PDF impossible.")));
    };
    // JSON makes the boundary independent of any reactive proxies in a catalogue record.
    worker.postMessage(
      { document, language: locale(), edition, images },
      images.map((image) => image.bytes.buffer as ArrayBuffer),
    );
  });
}
