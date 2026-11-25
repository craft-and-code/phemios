import { t } from "../i18n";
import type { ReportCanvas } from "./artist-report-canvas";
import type { ArtistReportTheme, MagazineEdition } from "./artist-report-themes";
import type { ReportColumn } from "./artist-report-pages";
type EditionRow = { title: string; year: number | null; reference?: string };
/** Four distinct discography grammars: journal ledger, concert setlist, record wall and book gallery. */
export function discographyPainter(
  c: ReportCanvas,
  edition: MagazineEdition,
  theme: ArtistReportTheme,
  bounds: () => ReportColumn,
  advance: () => void,
  paragraph: (
    text: string,
    size?: number,
    tone?: "ink" | "accent" | "muted",
    type?: string,
  ) => void,
) {
  const { doc, text, box, photo, fitted } = c;
  let tile = 0,
    rowY = 0,
    rowHeight = 0,
    ordinal = 0,
    group = "";
  const reset = () => {
    tile = 0;
    rowHeight = 0;
  };
  function flush() {
    if (tile) {
      doc.y = rowY + rowHeight + 22;
      reset();
    }
  }
  function ensure(height: number) {
    if (doc.y + height > bounds().bottom) advance();
  }
  function draw(row: EditionRow, owned: boolean, detail = "") {
    const image = c.images.find(
      (image) => image.kind === "cover" && image.reference === row.reference,
    );
    const status = t(owned ? "Possédé" : "Manquant"),
      year = row.year === null ? "—" : String(row.year);
    const nameColour = owned ? (edition === "nocturne" ? "#a5d6b0" : "#205a40") : theme.ink;
    let { x, width } = bounds();
    const caption = [status, detail].filter(Boolean).join(" · ");
    const captionHeight = (width: number, size = 9) => {
      doc.font("ReportFallback").fontSize(size);
      return doc.heightOfString(caption, { width, lineGap: 2 });
    };
    ordinal++;
    if (edition === "editorial") {
      flush();
      doc.font(c.fontFor(row.title, true)).fontSize(20);
      const th = doc.heightOfString(row.title, { width: width - 190 });
      const height = Math.max(98, th + captionHeight(width - 178) + 27);
      if (height > doc.page.height - 240) {
        paragraph(row.title, 12, "ink", "H3");
        paragraph(`${year} · ${status} · ${detail}`, 9, "muted");
        return;
      }
      ensure(height);
      ({ x, width } = bounds());
      const y = doc.y;
      text(year, x, y + 8, 74, 28, theme.accent, true);
      box(x + 86, y, 72, 72, theme.soft);
      photo(image, x + 86, y, 72, 72);
      text(row.title, x + 178, y + 1, width - 178, 20, nameColour, true);
      text(
        [status, detail].filter(Boolean).join(" · "),
        x + 178,
        doc.y + 7,
        width - 178,
        9,
        theme.muted,
      );
      box(x, y + height - 7, width, 0.5, theme.soft);
      doc.y = y + height + 13;
      return;
    }
    if (edition === "nocturne") {
      flush();
      doc.font(c.fontFor(row.title, true)).fontSize(26);
      const title = row.title.toLocaleUpperCase(),
        th = doc.heightOfString(title, { width: width - 156 });
      const height = Math.max(114, th + captionHeight(width - 150) + 48);
      if (height > doc.page.height - 280) {
        paragraph(row.title, 13, "ink", "H3");
        paragraph(`${year} · ${status} · ${detail}`, 9, "muted");
        return;
      }
      ensure(height);
      ({ x, width } = bounds());
      const y = doc.y;
      text(
        `${String(ordinal).padStart(2, "0")} / ${year}`,
        x,
        y,
        width - 140,
        12,
        theme.accent,
        true,
      );
      text(title, x, y + 26, width - 150, 26, nameColour, true);
      text([status, detail].filter(Boolean).join(" · "), x, doc.y + 8, width - 150, 9, theme.muted);
      box(x + width - 103, y + 5, 96, 96, theme.soft);
      photo(image, x + width - 103, y + 5, 96, 96);
      box(x, y + height - 8, width, 0.7, theme.accent, 0.4);
      doc.y = y + height + 13;
      return;
    }
    const columns = edition === "panorama" ? 2 : 3,
      gap = edition === "panorama" ? 28 : 15,
      tw = (width - (columns - 1) * gap) / columns;
    const cover = edition === "panorama" ? tw * 0.61 : tw;
    doc.font(c.fontFor(row.title, true)).fontSize(edition === "panorama" ? 19 : 12);
    const titleWidth = edition === "panorama" ? tw - cover - 13 : tw,
      th = doc.heightOfString(row.title, { width: titleWidth });
    const height =
      (edition === "panorama"
        ? Math.max(cover, th + captionHeight(titleWidth) + 65) + 26
        : cover + th + captionHeight(tw, 8) + 55) + (group ? 19 : 0);
    if (height > doc.page.height - 240) {
      flush();
      paragraph(row.title, 12, "ink", "H3");
      paragraph(`${year} · ${status} · ${detail}`, 9, "muted");
      return;
    }
    if (!tile) {
      rowY = doc.y;
      rowHeight = 0;
    }
    if (rowY + height > bounds().bottom) {
      advance();
      rowY = doc.y;
      tile = 0;
      rowHeight = 0;
      ({ x, width } = bounds());
    }
    const xx = x + tile * (tw + gap),
      y = rowY + (group ? 19 : 0);
    if (group) text(group.toLocaleUpperCase(), xx, rowY, tw, 8, theme.accent);
    const ground = edition === "studio" ? (ordinal % 2 ? theme.accent : "#f1b960") : theme.soft;
    box(xx, y, cover, cover, ground);
    if (!photo(image, xx, y, cover, cover)) {
      fitted(
        edition === "studio" ? String(ordinal).padStart(2, "0") : year,
        xx + 12,
        y + cover * 0.27,
        cover - 24,
        cover * 0.57,
        edition === "studio" ? 64 : 48,
        edition === "studio" ? theme.paper : theme.ink,
      );
    }
    if (edition === "panorama") {
      const tx = xx + cover + 13;
      text(year, tx, y, tw - cover - 13, 31, theme.accent, true);
      text(row.title, tx, y + 45, tw - cover - 13, 19, nameColour, true);
      text(
        [status, detail].filter(Boolean).join(" · "),
        tx,
        doc.y + 12,
        tw - cover - 13,
        9,
        theme.muted,
      );
    } else {
      text(year, xx, y + cover + 10, tw, 9, theme.accent);
      text(row.title, xx, y + cover + 28, tw, 12, nameColour, true);
      text([status, detail].filter(Boolean).join(" · "), xx, doc.y + 6, tw, 8, theme.muted);
    }
    rowHeight = Math.max(rowHeight, height);
    tile++;
    if (tile === columns) {
      doc.y = rowY + rowHeight + 22;
      reset();
    } else doc.y = rowY;
  }
  return {
    draw,
    flush,
    reset,
    category: (title: string) => {
      group = title;
    },
  };
}
