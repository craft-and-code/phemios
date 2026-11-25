import { t } from "../i18n";
import type { ArtistReport } from "./artist-report";
import type { ReportCanvas } from "./artist-report-canvas";
import type { ReportSection } from "./artist-report-content";
import type { ArtistReportTheme, MagazineEdition } from "./artist-report-themes";
export type ReportColumn = { x: number; width: number; top: number; bottom: number };
const column = (x: number, width: number, top: number, bottom: number): ReportColumn => ({
  x,
  width,
  top,
  bottom,
});
/** Page roles have independent spatial compositions, rather than a colour-swapped common grid. */
export function magazinePage(
  c: ReportCanvas,
  report: ArtistReport,
  edition: MagazineEdition,
  theme: ArtistReportTheme,
  kind: ReportSection,
  title: string,
  page: number,
  continued: boolean,
): ReportColumn[] {
  const { doc, box, text, fitted, photo } = c,
    w = doc.page.width,
    h = doc.page.height,
    m = 42,
    bottom = h - 53;
  const biography = kind === "biography",
    facts = kind === "facts",
    records = kind === "discography" || kind === "editions";
  const illustrated =
    facts ||
    (biography && (!continued || edition === "studio" || edition === "panorama")) ||
    (edition === "panorama" && !records);
  const illustration = illustrated ? c.nextPhoto(facts ? "portrait" : undefined) : undefined;
  const portrait = illustration,
    story = illustration;
  const cols = (count: number, top: number) =>
    Array.from({ length: count }, (_, i) =>
      column(
        m + i * ((w - 2 * m - (count - 1) * 24) / count + 24),
        (w - 2 * m - (count - 1) * 24) / count,
        top,
        bottom,
      ),
    );
  box(0, 0, w, h, theme.paper);
  if (edition === "editorial") {
    text("PHÉMIOS", m, 27, w - 2 * m, 10, theme.ink, true);
    text(String(page).padStart(2, "0"), w - 78, 27, 35, 10, theme.accent);
    box(m, 53, w - 2 * m, 0.6, theme.ink);
    if (facts && portrait) {
      box(0, 85, w * 0.45, h - 215, theme.soft);
      photo(portrait, 0, 85, w * 0.45, h - 215);
      fitted(t("REPÈRES"), w * 0.52, 100, w * 0.41, 100, 47, theme.ink, "H2");
      text(t("DANS VOTRE BIBLIOTHÈQUE"), 22, h - 112, w * 0.43, 8, theme.accent);
      text(
        `${report.albums.length} ${t("Possédé")} / ${report.missing.length} ${t("Manquant")}`,
        22,
        h - 92,
        w * 0.43,
        11,
        theme.ink,
      );
      return [column(w * 0.52, w * 0.41, 224, bottom)];
    }
    fitted(title, m, 85, w - 2 * m, 100, continued ? 38 : 51, theme.ink, "H2");
    if (biography && !continued && story) {
      const cw = (w - 2 * m - 24) / 2;
      box(m + cw + 24, 211, cw, 242, theme.soft);
      photo(story, m + cw + 24, 211, cw, 242);
      text(t("LE RÉCIT"), m + cw + 24, 464, cw, 8, theme.accent);
      return [column(m, cw, 212, bottom), column(m + cw + 24, cw, 490, bottom)];
    }
    return records ? [column(m, w - 2 * m, 200, bottom)] : cols(2, continued ? 165 : 205);
  }
  if (edition === "nocturne") {
    if (facts && portrait) {
      photo(portrait, w * 0.62, 0, w * 0.38, h);
      box(0, 0, w * 0.57, h, theme.paper, 0.96);
      fitted(t("L’ESSENTIEL"), 44, 105, w * 0.53, 120, 71, theme.accent, "H2");
    } else if (biography && !continued && story) {
      photo(story, 44, 85, w - 88, h * 0.39);
      fitted(t("LE SON & L’HISTOIRE"), 44, h * 0.51, w - 88, h * 0.1, 68, theme.ink, "H2");
    } else {
      fitted(title.toLocaleUpperCase(), 44, 105, w - 88, 115, continued ? 53 : 67, theme.ink, "H2");
    }
    box(22, 26, 5, 52, theme.accent);
    text("PHÉMIOS", 44, 28, w - 88, 14, theme.accent, true);
    text(
      `${String(page).padStart(2, "0")} / ${t("PORTRAIT SONORE")}`,
      44,
      58,
      w - 88,
      8,
      theme.muted,
    );
    if (facts) return portrait ? [column(44, w * 0.46, 282, bottom)] : cols(2, 244);
    if (biography)
      return continued || !story ? cols(2, 240) : [column(52, w - 104, h * 0.66, bottom)];
    return records ? [column(44, w - 88, 244, bottom)] : cols(2, 244);
  }
  if (edition === "studio") {
    for (let x = 22; x < w; x += 40) box(x, 0, 0.3, h, theme.accent, 0.1);
    for (let y = 22; y < h; y += 40) box(0, y, w, 0.3, theme.accent, 0.1);
    text("PHÉMIOS", m, 28, w - 2 * m, 11, theme.ink, true);
    doc.save().fillOpacity(0.19);
    text(String(page).padStart(2, "0"), w - 205, 39, 185, 125, theme.accent, true);
    doc.restore();
    fitted(title.toLocaleUpperCase(), m, 100, w - 220, 100, 39, theme.ink, "H2");
    if (facts && !continued && portrait) {
      doc.save().circle(145, 285, 103).fill(theme.soft).restore();
      photo(portrait, 42, 182, 206, 206, true);
      box(286, 200, w - 328, 177, "#f1b960");
      text(String(report.albums.length).padStart(2, "0"), 302, 207, w - 360, 68, theme.ink, true);
      text(t("ÉDITIONS POSSÉDÉES"), 302, 304, w - 360, 9, theme.ink);
      return cols(2, 438);
    }
    if (biography && !continued && story) {
      box(m, 222, (w - 2 * m) * 0.68, 198, theme.soft);
      photo(story, m, 222, (w - 2 * m) * 0.68, 198);
      doc
        .save()
        .translate(w - 81, 405)
        .rotate(-90);
      text(t("ÉCOUTER / VOIR / COMPRENDRE"), 0, 0, 178, 11, theme.accent, true);
      doc.restore();
      return cols(3, 455);
    }
    if (biography && continued && story) {
      box(w - 204, 222, 162, h - 300, theme.soft);
      photo(story, w - 204, 222, 162, h - 300);
      return [column(m, 154, 222, bottom), column(m + 177, 154, 222, bottom)];
    }
    return records ? [column(m, w - 2 * m, 222, bottom)] : cols(facts ? 2 : 3, 222);
  }
  // Panorama is a book spread: image and reading page exchange sides between chapters.
  if ((facts || biography) && illustration) {
    const iw = facts ? w * 0.55 : w * 0.43,
      flip = biography && continued && page % 2 === 1;
    photo(facts ? portrait : story, flip ? w - iw : 0, 0, iw, h);

    const x = flip ? 42 : facts ? w * 0.61 : w * 0.49,
      available = flip ? w * 0.45 : w - x - 40;
    text("PHÉMIOS", x, 28, available, 10, theme.ink, true);
    text(`${page}`, w - 65, 28, 30, 9, theme.accent);
    fitted(facts ? t("REPÈRES") : title, x, 81, available, 92, 49, theme.ink, "H2");
    box(x, 186, available, 0.6, theme.accent);
    return [column(x, available, 211, bottom)];
  }
  text("PHÉMIOS", m, 25, w - 2 * m, 11, theme.ink, true);
  text(`${page}`, w - 73, 25, 35, 10, theme.accent);
  fitted(title, m, 71, w - 2 * m, 95, 52, theme.ink, "H2");
  if (records) return [column(m, w - 2 * m, 186, bottom)];
  if (!story) return cols(2, 195);
  photo(story, w * 0.68, 0, w * 0.32, h);
  return [column(m, w * 0.57, 195, bottom)];
}
