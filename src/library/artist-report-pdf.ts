import PDFDocument from "pdfkit";
import { toBytes } from "pdfkit/output";
import { t, locale, countryName } from "../i18n";
import { wikipediaBlocks, wikipediaLinks } from "../encyclopedia/wikipedia";
import { artistActivityLabel, artistDateLabels, artistTypeLabel } from "./artist-activity";
import { artistCatalogue } from "./artist-catalogue";
import { releaseCategoryDetail } from "./release-types";
import { trackCreditDescription } from "./track-detail";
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
export async function artistReportPdf(report: ArtistReport, font: Uint8Array): Promise<Uint8Array> {
  if (
    font.byteLength > 4 * 1024 * 1024 ||
    !font.byteLength ||
    JSON.stringify(report).length > 8 * 1024 * 1024
  )
    throw Error(t("Fiche artiste trop volumineuse."));
  const doc = new Document({
    font: null,
    autoFirstPage: false,
    bufferPages: true,
    size: "A4",
    margins: { top: margin, left: margin, right: margin, bottom: 56 },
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
      colour = ink,
      type = "P",
      x = margin,
      available = width(),
    ) => {
      if (!text.trim()) return;
      doc
        .fontSize(size)
        .fillColor(colour)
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
      paragraph(title, 16, accent, "H2");
    };
    const ordered = <T extends { title: string; year: number | null }>(rows: readonly T[]) =>
      [...rows].sort(
        (a, b) =>
          (a.year ?? Infinity) - (b.year ?? Infinity) || a.title.localeCompare(b.title, locale()),
      );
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
        owned ? accent : ink,
        "P",
        margin + 48,
        width() - 48,
      );
    };
    paragraph("PHÉMIOS", 10, accent);
    paragraph(report.artist.name, 30, ink, "H1");
    paragraph(
      `${t("Fiche de l’artiste")} · ${new Date(report.generatedAt).toLocaleDateString(locale())}`,
      10,
      muted,
    );
    paragraph(
      t("Document personnel établi à partir des informations connues de votre bibliothèque."),
      9,
      muted,
    );
    section(t("Fiche de l’artiste"));
    const artist = report.artist,
      activity = artist.activity;
    const fact = (label: string, value?: string | null) => {
      if (value) paragraph(`${label} : ${value}`);
    };
    fact(t("Pays"), countryName(artist.countryCode, artist.country ?? artist.countryCode ?? ""));
    fact(t("Type"), activity?.kind ? artistTypeLabel(activity.kind) : undefined);
    if (activity) fact(t("Statut"), artistActivityLabel(activity));
    const dates = artistDateLabels(activity?.kind);
    fact(dates[0], activity?.began);
    fact(dates[1], activity?.ended);
    fact(t("Genres"), (artist.genres ?? [artist.genre]).filter(Boolean).join(" · "));
    fact(t("Site Internet"), activity?.homepage);
    fact(t("Nom de tri"), report.relations.display?.sort_name ?? artist.sortName);
    fact(t("Alias"), report.relations.display?.aliases.join(" · "));
    const biography = report.biography?.text ?? artist.biography;
    if (biography.trim()) {
      section(t("Biographie"));
      for (const block of wikipediaBlocks(biography)) {
        if (block.heading) {
          ensure(45);
          paragraph(block.text, 12, accent, "H3");
        } else paragraph(block.text);
      }
      if (!report.biography)
        paragraph(
          t("Biographie conservée dans le catalogue ; son texte peut être un extrait."),
          8,
          muted,
        );
    }
    const catalogue = artistCatalogue(artist, report.albums);
    const principal = catalogue.principal.filter(
      (album) => !album.compilation && album.releaseCategory !== "compilation",
    );
    const studio = principal.filter((album) => album.releaseCategory !== "live");
    if (studio.length || report.missing.length) {
      section(t("Discographie connue"));
      paragraph(
        t(
          "Possédé : nom en vert et mention explicite. Manquant : nom en noir. Les sorties inconnues du catalogue ne sont pas inventées.",
        ),
        9,
        muted,
      );
      for (const row of ordered([
        ...studio.map((row) => ({ ...row, owned: true })),
        ...report.missing.map((row) => ({ ...row, owned: false })),
      ]))
        edition(
          row,
          row.owned,
          "releaseCategory" in row ? releaseCategoryDetail(row.releaseCategory) : "",
        );
    }
    for (const [title, rows] of [
      [t("Concerts"), principal.filter((album) => album.releaseCategory === "live")],
      [t("Participations"), catalogue.participations],
      [t("Compilations"), catalogue.compilations],
    ] as const) {
      if (!rows.length) continue;
      section(title);
      for (const row of ordered(rows))
        edition(row, true, row.artist !== artist.reference ? (row.artistName ?? "") : "");
    }
    for (const [side, title] of [
      ["member", t("Membres")],
      ["group", t("Groupes et collaborations")],
    ] as const) {
      const rows = report.relations.memberships?.items.filter((row) => row.side === side) ?? [];
      if (!rows.length) continue;
      section(title);
      for (const row of rows)
        paragraph(
          [
            row.credited_as || row.name,
            row.role === "member of band"
              ? t("Membre du groupe")
              : trackCreditDescription({ role: row.role }),
            ...row.attributes.map((role) => trackCreditDescription({ role })),
            [row.began, row.ended].filter(Boolean).join(" - "),
            row.source === "musicbrainz" ? "MusicBrainz" : row.source,
          ]
            .filter(Boolean)
            .join(" · "),
        );
    }
    for (const [title, page] of [
      [t("Contributions aux pistes"), report.relations.credit_contributions?.tracks],
      [t("Contributions aux éditions"), report.relations.credit_contributions?.editions],
    ] as const) {
      if (!page?.items.length) continue;
      section(title);
      for (const row of page.items)
        paragraph(
          [
            row.title,
            row.album_title,
            ...(row.roles ?? []).map((role) => trackCreditDescription({ role })),
          ]
            .filter(Boolean)
            .join(" · "),
        );
    }
    if (artist.relations?.length) {
      section(t("Collaborations"));
      for (const row of artist.relations) paragraph(`${row.name} · ${row.kind} · ${row.source}`);
    }
    const annotation = report.annotation;
    if (annotation) {
      section(t("Annotations de l’artiste"));
      if (annotation.rating !== null) fact(t("Note"), `${annotation.rating}/5`);
      if (annotation.loved) paragraph(t("Artiste favori"));
      if (annotation.tags.length) fact(t("Étiquettes"), annotation.tags.join(" · "));
      if (annotation.note?.trim()) {
        for (const block of report.noteBlocks ?? [{ heading: false, text: annotation.note }]) {
          if (block.heading) {
            ensure(45);
            paragraph(block.text, 12, accent, "H3");
          } else paragraph(block.text);
        }
      }
    }
    const credit = artist.biographyCredit;
    if (credit || report.biography || activity?.sourceId) {
      section(t("Sources"));
      if (activity?.sourceId)
        paragraph(`MusicBrainz : https://musicbrainz.org/artist/${activity.sourceId}`, 8, muted);
      if (report.biography) {
        const links = wikipediaLinks(report.biography);
        paragraph(
          `Wikipédia · ${report.biography.language.toUpperCase()} · ${t("Révision")} ${report.biography.revision}`,
          8,
          muted,
        );
        for (const line of [
          links.article,
          links.authors,
          links.revision,
          `CC BY-SA 4.0 : ${links.license}`,
        ])
          paragraph(line, 8, muted);
      } else if (credit) paragraph(`${credit.url} · ${credit.lang} · ${credit.licence}`, 8, muted);
      paragraph(
        t(
          "MusicBrainz : données musicales sous leurs licences d’origine. Notes personnelles : compte courant uniquement.",
        ),
        8,
        muted,
      );
    }
    structure.end();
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
    doc.end();
    const bytes = await output;
    if (bytes.byteLength > 32 * 1024 * 1024) throw Error(t("Fiche artiste trop volumineuse."));
    return bytes;
  } catch (failure) {
    doc.destroy(failure instanceof Error ? failure : new Error(String(failure)));
    throw failure;
  }
}
