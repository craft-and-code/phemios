import PDFDocument from "pdfkit";
import { toBytes } from "pdfkit/output";
import { t, locale } from "../i18n";
import { writeArtistReport, type ReportTone } from "./artist-report-content";
import { magazineWriter } from "./artist-report-magazine";
import {
  isArtistReportEdition,
  artistReportImageLimit,
  artistReportImageBytes,
  type ArtistReportEdition,
  type ArtistReportImage,
} from "./artist-report-editions";
import type { ArtistReport } from "./artist-report";

const ink = "#24282c",
  accent = "#165a52",
  muted = "#565f68",
  margin = 48;
/** PDFKit 0.21 accepts null to avoid loading browser-external standard font metrics; @types is 0.17. */
const Document = PDFDocument as unknown as new (
  options: Omit<PDFKit.PDFDocumentOptions, "font"> & { font: null },
) => PDFKit.PDFDocument;
/** Local, searchable A4 report with embedded Unicode font, tagged text and explicit ownership labels. */
export async function artistReportPdf(
  report: ArtistReport,
  font: Uint8Array,
  options: {
    edition?: ArtistReportEdition;
    images?: readonly ArtistReportImage[];
    displayFont?: Uint8Array;
  } = {},
): Promise<Uint8Array> {
  if (options.edition !== undefined && !isArtistReportEdition(options.edition))
    throw Error(t("Édition PDF inconnue."));
  if (
    (options.images?.length ?? 0) > artistReportImageLimit ||
    (options.images ?? []).some(
      (image) => !(image.bytes instanceof Uint8Array) || image.bytes.byteLength > 6 * 1024 * 1024,
    ) ||
    (options.images ?? []).reduce((sum, image) => sum + image.bytes.byteLength, 0) >
      artistReportImageBytes
  )
    throw Error(t("Visuels du PDF trop volumineux."));
  if (
    report.artist.name.length > 512 ||
    font.byteLength > 4 * 1024 * 1024 ||
    !font.byteLength ||
    JSON.stringify(report).length > 8 * 1024 * 1024
  )
    throw Error(t("Fiche artiste trop volumineuse."));
  if (
    options.edition &&
    options.edition !== "print" &&
    (!options.displayFont?.byteLength || options.displayFont.byteLength > 4 * 1024 * 1024)
  )
    throw Error(t("Police du modèle PDF indisponible."));
  const doc = new Document({
    font: null,
    autoFirstPage: false,
    bufferPages: true,
    size: "A4",
    layout: options.edition === "panorama" ? "landscape" : "portrait",
    margins:
      options.edition && options.edition !== "print"
        ? { top: 0, left: 0, right: 0, bottom: 0 }
        : { top: margin, left: margin, right: margin, bottom: 56 },
    pdfVersion: "1.7",
    tagged: true,
    displayTitle: true,
    lang: locale(),
    info: {
      Title: report.artist.name,
      Author: "Phémios",
      Subject: t("Fiche de l’artiste"),
      CreationDate: new Date(report.generatedAt),
    },
  });
  const output = toBytes(doc);
  // A synchronous layout error can precede the stream's terminal error.
  void output.catch(() => {});
  let pages = 0;
  doc.on("pageAdded", () => {
    if (++pages > 256) throw Error(t("Fiche artiste trop volumineuse."));
  });
  try {
    doc.font(font);
    doc.addPage();
    const structure = doc.struct("Document");
    doc.addStructure(structure);
    const width = () => doc.page.width - 2 * margin;
    const ensure = (height: number) => {
      if (doc.y + height > doc.page.height - 56) doc.addPage();
    };
    const paragraph = (
      text: string,
      size = 10,
      colour: ReportTone = "ink",
      type = "P",
      x = margin,
      available = width(),
    ) => {
      if (!text.trim()) return;
      doc
        .fontSize(size)
        .fillColor({ ink, accent, muted }[colour])
        .text(text.replace(/\t/g, "    ") + " ", x, doc.y, {
          width: available,
          lineGap: 2,
          structParent: structure,
          structType: type,
        });
      doc.moveDown(0.25);
    };
    const section = (title: string) => {
      ensure(84);
      if (doc.y > margin) doc.y += 8;
      paragraph(title, 16, "accent", "H2");
    };
    const edition = (row: { title: string; year: number | null }, owned: boolean, detail = "") => {
      ensure(34);
      const y = doc.y;
      doc
        .fontSize(9)
        .fillColor(muted)
        .text(row.year === null ? "n.d." : String(row.year), margin, y, {
          width: 40,
          lineBreak: false,
          structParent: structure,
        });
      doc.y = y;
      paragraph(
        `${row.title} - ${t(owned ? "Possédé" : "Manquant")}${detail ? ` · ${detail}` : ""}`,
        10,
        owned ? "accent" : "ink",
        "P",
        margin + 48,
        width() - 48,
      );
    };
    const writer = {
      intro: () => {
        paragraph("PHÉMIOS", 10, "accent");
        paragraph(report.artist.name, 30, "ink", "H1");
        paragraph(
          `${t("Fiche de l’artiste")} · ${new Date(report.generatedAt).toLocaleDateString(locale())}`,
          10,
          "muted",
        );
        paragraph(
          t("Document personnel établi à partir des informations connues de votre bibliothèque."),
          9,
          "muted",
        );
      },
      paragraph,
      ensure,
      section,
      edition,
      fact: (label: string, value?: string | null) => {
        if (value) paragraph(`${label} : ${value}`);
      },
    };
    const magazine =
      options.edition && options.edition !== "print"
        ? magazineWriter(
            doc,
            structure,
            report,
            font,
            options.edition,
            options.images ?? [],
            options.displayFont!,
          )
        : undefined;
    writeArtistReport(report, magazine?.writer ?? writer);
    if (magazine) magazine.finish();
    else {
      const range = doc.bufferedPageRange();
      for (let index = range.start; index < range.start + range.count; index++) {
        doc.switchToPage(index);
        const bottomMargin = doc.page.margins.bottom;
        // Footer text sits outside the body flow; otherwise PDFKit adds a new page for it.
        doc.page.margins.bottom = 0;
        doc.markContent("Artifact", { type: "Pagination" });
        doc
          .fontSize(8)
          .fillColor(muted)
          .text(
            `Phémios · ${t("Fiche de l’artiste")} · ${index + 1} / ${range.count}`,
            margin,
            doc.page.height - 32,
            { width: width(), align: "right", lineBreak: false },
          );
        doc.endMarkedContent();
        doc.page.margins.bottom = bottomMargin;
      }
    }
    structure.end();
    doc.end();
    const bytes = await output;
    if (bytes.byteLength > 32 * 1024 * 1024) throw Error(t("Fiche artiste trop volumineuse."));
    return bytes;
  } catch (failure) {
    doc.destroy(failure instanceof Error ? failure : new Error(String(failure)));
    throw failure;
  }
}
