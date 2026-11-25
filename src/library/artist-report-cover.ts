import { t, locale } from "../i18n";
import type { ArtistReport } from "./artist-report";
import type { ReportCanvas } from "./artist-report-canvas";
import type { ArtistReportTheme, MagazineEdition } from "./artist-report-themes";
/** Independent art direction: editorial cover, concert poster, art journal and landscape monograph. */
export function magazineCover(
  c: ReportCanvas,
  report: ArtistReport,
  edition: MagazineEdition,
  theme: ArtistReportTheme,
) {
  const { doc, box, text, fitted, photo } = c,
    w = doc.page.width,
    h = doc.page.height;
  const hero = c.nextPhoto("background");
  const name = report.artist.name,
    genres = (report.artist.genres ?? [report.artist.genre]).filter(Boolean).join(" / "),
    date = new Date(report.generatedAt).toLocaleDateString(locale());
  box(0, 0, w, h, theme.paper);
  if (edition === "editorial") {
    text("PHÉMIOS", 38, 27, w - 76, 13, theme.ink, true);
    text(`${t("ÉDITORIAL")} / ${date}`, w - 220, 31, 180, 8, theme.accent);
    fitted(name, 35, 78, w - 70, 190, 88, theme.ink);
    doc
      .save()
      .moveTo(38, 57)
      .lineTo(w - 38, 57)
      .lineWidth(0.6)
      .stroke(theme.ink)
      .restore();
    box(38, 285, w - 76, h - 463, theme.soft);
    photo(hero, 38, 285, w - 76, h - 463);
    box(0, h - 178, w * 0.64, 92, theme.paper);
    text(t("UNE VIE EN MUSIQUE"), 38, h - 158, w * 0.58, 24, theme.ink, true);
    text(genres, 38, h - 119, w * 0.58, 11, theme.accent);
    text(t("Portrait / Discographie / Carnet"), 38, h - 37, w - 76, 9, theme.muted);
  } else if (edition === "nocturne") {
    photo(hero, 44, 85, w - 88, h - 430);
    box(0, 0, w, 85, "#080f16", 0.83);
    box(0, h - 345, w, 345, "#080f16", 0.84);
    box(24, 105, 6, h - 130, theme.accent);
    text("PHÉMIOS", 46, 25, w - 92, 16, theme.accent, true);
    text(`${t("PORTRAITS SONORES")} / ${date}`, 46, 57, w - 92, 8, "#ffffff");
    fitted(name.toLocaleUpperCase(locale()), 46, h - 312, w - 92, 230, 96, "#ffffff");
    text(genres.toUpperCase(), 46, h - 69, w - 92, 13, theme.accent, true);
    text(t("L’HISTOIRE DERRIÈRE LE SON"), 46, h - 35, w - 92, 10, "#ffffff");
  } else if (edition === "studio") {
    const x = 35;
    box(w * 0.71, 0, w * 0.29, h, theme.accent);
    box(0, h * 0.71, w * 0.71, h * 0.29, "#f1b960");
    text("PHÉMIOS", x, 28, w - 70, 14, theme.ink, true);
    text(`${t("STUDIO D’ARTISTE")} / ${date}`, x, 57, w - 70, 8, theme.ink);
    box(0, 82, w, 255, theme.paper);
    fitted(name.toLocaleUpperCase(locale()), x, 100, w - 70, 235, 74, theme.ink);
    doc
      .save()
      .circle(w * 0.53, h * 0.66, w * 0.34)
      .fill(theme.soft)
      .restore();
    photo(hero, w * 0.19, h * 0.66 - w * 0.34, w * 0.68, w * 0.68, true);
    box(25, h - 81, w * 0.49, 61, theme.paper);
    text(genres.toUpperCase(), 40, h - 70, w * 0.43, 14, theme.ink, true);
    text(t("SONS / FORMES / TRAJECTOIRES"), 40, h - 42, w * 0.43, 8, theme.accent);
    text("01", w - 150, h - 125, 115, 80, theme.paper, true);
  } else {
    photo(hero, w * 0.36, 0, w * 0.64, h);
    box(0, 0, w * 0.36, h, theme.paper);
    text("PHÉMIOS", 32, 25, w * 0.31, 13, theme.ink, true);
    text(t("LA COLLECTION"), 32, 61, w * 0.31, 9, theme.accent);
    fitted(name, 32, 132, w * 0.31 - 28, 286, 65, theme.ink);
    doc
      .save()
      .moveTo(32, h - 135)
      .lineTo(w * 0.3, h - 135)
      .lineWidth(0.7)
      .stroke(theme.accent)
      .restore();
    text(genres, 32, h - 117, w * 0.29, 14, theme.ink);
    text(date, 32, h - 43, w * 0.29, 9, theme.muted);
  }
}
