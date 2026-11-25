import { missingAlbum } from "./missing-album";
import { t, locale, countryName } from "../i18n";
import { wikipediaBlocks, wikipediaLinks } from "../encyclopedia/wikipedia";
import { artistActivityLabel, artistDateLabels, artistTypeLabel } from "./artist-activity";
import { artistCatalogue } from "./artist-catalogue";
import { releaseCategoryDetail } from "./release-types";
import { trackCreditDescription } from "./track-detail";
import type { ArtistReport } from "./artist-report";
export type ReportTone = "ink" | "accent" | "muted";
export type ReportSection =
  "facts" | "biography" | "discography" | "editions" | "details" | "notes" | "sources";
export interface ArtistReportWriter {
  intro: () => void;
  ensure: (height: number) => void;
  paragraph: (text: string, size?: number, tone?: ReportTone, type?: string) => void;
  section: (title: string, kind: ReportSection) => void;
  fact: (label: string, value?: string | null) => void;
  edition: (
    row: { title: string; year: number | null; reference?: string },
    owned: boolean,
    detail?: string,
  ) => void;
}
/** Shared facts, attribution and private notes are identical across print and magazine editions. */
export function writeArtistReport(report: ArtistReport, writer: ArtistReportWriter) {
  const { paragraph, section, edition, fact, ensure } = writer;
  const ordered = <T extends { title: string; year: number | null }>(rows: readonly T[]) =>
    [...rows].sort(
      (a, b) =>
        (a.year ?? Infinity) - (b.year ?? Infinity) || a.title.localeCompare(b.title, locale()),
    );
  writer.intro();
  section(t("Fiche de l’artiste"), "facts");
  const artist = report.artist,
    activity = artist.activity;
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
    section(t("Biographie"), "biography");
    for (const block of wikipediaBlocks(biography)) {
      if (block.heading) {
        ensure(45);
        paragraph(block.text, 12, "accent", "H3");
      } else paragraph(block.text);
    }
    if (!report.biography)
      paragraph(
        t("Biographie conservée dans le catalogue ; son texte peut être un extrait."),
        8,
        "muted",
      );
  }
  const catalogue = artistCatalogue(artist, report.albums);
  const principal = catalogue.principal.filter(
    (album) => !album.compilation && album.releaseCategory !== "compilation",
  );
  const studio = principal.filter((album) => album.releaseCategory !== "live");
  if (studio.length || report.missing.length) {
    section(t("Discographie connue"), "discography");
    paragraph(
      t(
        "Possédé et Manquant indiquent la présence dans votre bibliothèque. Les sorties inconnues du catalogue ne sont pas inventées.",
      ),
      9,
      "muted",
    );
    for (const row of ordered([
      ...studio.map((row) => ({ ...row, owned: true })),
      ...report.missing.map((row) => ({
        ...row,
        reference: missingAlbum(row).reference,
        owned: false,
      })),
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
    section(title, "editions");
    for (const row of ordered(rows))
      edition(row, true, row.artist !== artist.reference ? (row.artistName ?? "") : "");
  }
  for (const [side, title] of [
    ["member", t("Membres")],
    ["group", t("Groupes et collaborations")],
  ] as const) {
    const rows = report.relations.memberships?.items.filter((row) => row.side === side) ?? [];
    if (!rows.length) continue;
    section(title, "details");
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
    section(title, "details");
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
    section(t("Collaborations"), "details");
    for (const row of artist.relations) paragraph(`${row.name} · ${row.kind} · ${row.source}`);
  }
  const annotation = report.annotation;
  if (annotation) {
    section(t("Annotations de l’artiste"), "notes");
    if (annotation.rating !== null) fact(t("Note"), `${annotation.rating}/5`);
    if (annotation.loved) paragraph(t("Artiste favori"));
    if (annotation.tags.length) fact(t("Étiquettes"), annotation.tags.join(" · "));
    if (annotation.note?.trim()) {
      for (const block of report.noteBlocks ?? [{ heading: false, text: annotation.note }]) {
        if (block.heading) {
          ensure(45);
          paragraph(block.text, 12, "accent", "H3");
        } else paragraph(block.text);
      }
    }
  }
  if (report.imageNotice) {
    section(t("Visuels"), "sources");
    paragraph(report.imageNotice, 8, "muted");
  }
  if (report.imageCredits?.length) {
    section(t("Crédits photographiques"), "sources");
    paragraph(t("Photos redimensionnées en conservant leur format."), 8, "muted");
    for (const image of report.imageCredits)
      paragraph(`${image.credit} · ${image.licence}\n${image.source}`, 8, "muted");
  }
  const credit = artist.biographyCredit;
  if (credit || report.biography || activity?.sourceId) {
    section(t("Sources"), "sources");
    if (activity?.sourceId)
      paragraph(`MusicBrainz : https://musicbrainz.org/artist/${activity.sourceId}`, 8, "muted");
    if (report.biography) {
      const links = wikipediaLinks(report.biography);
      paragraph(
        `Wikipédia · ${report.biography.language.toUpperCase()} · ${t("Révision")} ${report.biography.revision}`,
        8,
        "muted",
      );
      for (const line of [
        links.article,
        links.authors,
        links.revision,
        `CC BY-SA 4.0 : ${links.license}`,
      ])
        paragraph(line, 8, "muted");
    } else if (credit) paragraph(`${credit.url} · ${credit.lang} · ${credit.licence}`, 8, "muted");
    paragraph(
      t(
        "MusicBrainz : données musicales sous leurs licences d’origine. Notes personnelles : compte courant uniquement.",
      ),
      8,
      "muted",
    );
  }
}
