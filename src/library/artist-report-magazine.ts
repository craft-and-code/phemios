import { t } from "../i18n";
import type { ArtistReport } from "./artist-report";
import type { ArtistReportWriter, ReportSection, ReportTone } from "./artist-report-content";
import { reportCanvas } from "./artist-report-canvas";
import { magazineCover } from "./artist-report-cover";
import { artistReportThemes, type MagazineEdition } from "./artist-report-themes";
import type { ArtistReportImage } from "./artist-report-editions";
import { magazinePage, type ReportColumn } from "./artist-report-pages";
import { discographyPainter } from "./artist-report-discography";
/** Shared bounded text flow; every edition owns its page architecture, type and discography grammar. */
export function magazineWriter(
  doc: PDFKit.PDFDocument,
  structure: PDFKit.PDFStructureElement,
  report: ArtistReport,
  font: Uint8Array,
  edition: MagazineEdition,
  images: readonly ArtistReportImage[],
  displayFont: Uint8Array,
) {
  const theme = artistReportThemes[edition],
    c = reportCanvas(doc, structure, font, images, displayFont, edition);
  const { text, box } = c;
  let kind: ReportSection = "facts",
    chapter = "",
    page = 0,
    column = 0,
    lead = true;
  let columns: ReportColumn[] = [
    { x: 42, width: doc.page.width - 84, top: 200, bottom: doc.page.height - 53 },
  ];
  const bounds = () => columns[column]!;
  const bodySize = { editorial: 12, nocturne: 11.5, studio: 10.5, panorama: 12.5 }[edition];
  function pageStart(title: string, continuation = false) {
    doc.addPage();
    page++;
    column = 0;
    records.reset();
    columns = magazinePage(c, report, edition, theme, kind, title, page, continuation);
    doc.y = bounds().top;
  }
  function advance() {
    if (column + 1 < columns.length) {
      column++;
      doc.y = bounds().top;
    } else pageStart(chapter, true);
  }
  function ensure(height: number) {
    if (doc.y + height > bounds().bottom) advance();
  }
  function paragraph(value: string, size = 10, tone: ReportTone = "ink", type = "P") {
    if (!value.trim()) return;
    records.flush();
    const heading = type.startsWith("H");
    let actual = heading ? size * 1.35 : (size * bodySize) / 10;
    if (kind === "biography" && lead && !heading) {
      actual *= edition === "editorial" ? 1.25 : 1.12;
      lead = false;
    }
    const family = c.fontFor(value, heading);
    let chars = Array.from(value.replace(/\t/g, "    "));
    while (chars.length) {
      ensure(actual * 2 + 8);
      const frame = bounds();
      doc.font(family).fontSize(actual);
      let lo = 1,
        hi = chars.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (
          doc.heightOfString(chars.slice(0, mid).join(""), { width: frame.width, lineGap: 3 }) <=
          frame.bottom - doc.y - 8
        )
          lo = mid;
        else hi = mid - 1;
      }
      if (lo < chars.length) {
        const space = chars.lastIndexOf(" ", lo);
        if (space > lo * 0.6) lo = space + 1;
      }
      text(
        chars.slice(0, lo).join(""),
        frame.x,
        doc.y,
        frame.width,
        actual,
        theme[tone],
        heading,
        type,
        family,
      );
      doc.y += edition === "panorama" ? 6 : 8;
      chars = chars.slice(lo);
      if (chars.length) advance();
    }
  }
  const records = discographyPainter(c, edition, theme, bounds, advance, paragraph);
  function section(title: string, next: ReportSection) {
    if (next === "editions" && (edition === "studio" || edition === "panorama")) {
      kind = next;
      records.category(title);
      return;
    }
    records.flush();
    if (next === "notes" && edition === "nocturne" && column === 0 && columns.length > 1) {
      column = 1;
      doc.y = bounds().top;
    }
    const starts =
      next === "facts" ||
      next === "biography" ||
      next === "discography" ||
      (["details", "sources"].includes(next) &&
        ["discography", "editions", "facts"].includes(kind));
    kind = next;
    if (starts) {
      chapter =
        next === "details"
          ? t("Connexions et carnet")
          : next === "sources"
            ? t("Crédits et sources")
            : title;
      lead = true;
      pageStart(chapter);
      if (next !== "details" && next !== "sources") return;
    }
    ensure(next === "editions" ? (edition === "nocturne" ? 180 : 190) : 70);
    const frame = bounds();
    doc.y += 13;
    if (edition === "nocturne") box(frame.x, doc.y - 5, 49, 3, theme.accent);
    text(
      edition === "nocturne" ? title.toLocaleUpperCase() : title,
      frame.x,
      doc.y,
      frame.width,
      edition === "panorama" ? 22 : 18,
      theme.accent,
      true,
      "H2",
    );
    doc.y += 12;
  }
  const writer: ArtistReportWriter = {
    intro: () => magazineCover(c, report, edition, theme),
    section,
    paragraph,
    ensure,
    fact: (label, value) => {
      if (value) {
        if (kind !== "facts") {
          paragraph(`${label} : ${value}`);
          return;
        }
        if (edition === "panorama") {
          paragraph(`${label.toLocaleUpperCase()} / ${value}`, 8.5);
          return;
        }
        ensure(62);
        paragraph(label.toLocaleUpperCase(), 7.5, "accent", "H3");
        paragraph(value, edition === "nocturne" ? 12 : 10, "ink");
      }
    },
    edition: records.draw,
  };
  return {
    writer,
    finish: () => {
      records.flush();
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i);
        doc.page.margins.bottom = 0;
        if (i) {
          doc.markContent("Artifact", { type: "Pagination" });
          box(42, doc.page.height - 36, doc.page.width - 84, 0.5, theme.soft);
          text(
            `PHÉMIOS / ${report.artist.name}`,
            42,
            doc.page.height - 26,
            doc.page.width - 150,
            7.5,
            theme.muted,
            false,
            "Artifact",
          );
          text(
            `${i + 1} / ${range.count}`,
            doc.page.width - 80,
            doc.page.height - 26,
            40,
            7.5,
            theme.muted,
            false,
            "Artifact",
          );
          doc.endMarkedContent();
        }
      }
    },
  };
}
