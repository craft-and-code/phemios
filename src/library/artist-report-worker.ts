import { artistReportPdf } from "./artist-report-pdf";
import { changeLanguage, t, type Language } from "../i18n";
import type { ArtistReport } from "./artist-report";
import fontUrl from "../../press/fonts/NotoSans-Variable.ttf?url";
const worker = self as unknown as {
  onmessage: ((event: MessageEvent<{ document: string; language: Language }>) => void) | null;
  postMessage: (value: unknown, transfer?: Transferable[]) => void;
};
worker.onmessage = async ({ data }) => {
  try {
    if (data.document.length > 8 * 1024 * 1024) throw Error(t("Fiche artiste trop volumineuse."));
    changeLanguage(data.language);
    const response = await fetch(fontUrl);
    if (!response.ok) throw Error(t("Police du PDF indisponible."));
    const bytes = new Uint8Array(
      await artistReportPdf(
        JSON.parse(data.document) as ArtistReport,
        new Uint8Array(await response.arrayBuffer()),
      ),
    );
    worker.postMessage({ ok: true, bytes }, [bytes.buffer]);
  } catch (failure) {
    worker.postMessage({
      ok: false,
      error: failure instanceof Error ? failure.message : String(failure),
    });
  }
};
