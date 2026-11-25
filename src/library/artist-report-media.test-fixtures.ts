import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { reportFixture } from "./artist-report.test-fixtures";
import { artistReportPdf } from "./artist-report-pdf";
import { appendArtistReportMissingCovers } from "./artist-report-missing-covers";
import type { ArtistReportImage, ArtistReportEdition } from "./artist-report-editions";
import type { AccountSession } from "./server";
/** Explicit evidence only: public provider pictures, never a real account/library snapshot. */
export async function publicMediaPdf(
  folder: string,
  edition: ArtistReportEdition,
  font: Uint8Array,
  displayFont: Uint8Array,
) {
  const value = JSON.parse(await readFile(join(folder, "portishead-photos.json"), "utf8")) as {
    photos: {
      kind: "portrait" | "background";
      base64: string;
      source: string;
      credit: string;
      licence: string;
    }[];
  };
  const report = structuredClone(reportFixture);
  report.artist = {
    ...report.artist,
    reference: "artist:portishead-evidence",
    name: "Portishead",
    genre: "",
    genres: [],
    country: null,
    artwork: false,
    principalReleaseCount: 0,
    activity: {
      kind: "Group",
      active: null,
      sourceId: "8f6bd1e4-fbe1-4f50-aa9b-94c450ec0f11",
      fetchedAt: 0,
    },
    biography: `Ce document vérifie l’intégration des visuels publics de Portishead dans les éditions magazine de Phémios. Il ne représente pas votre bibliothèque. Les photographies viennent de Wikimedia Commons ; les auteurs, licences et liens des fichiers sont indiqués à la fin du document.

== Une galerie variée ==
Les photos ont été réellement téléchargées par le client de collecte. L’article identifié fournit ses images et sa catégorie Commons, reliée par Wikidata, permet de compléter la galerie sans rechercher un autre artiste homonyme. Chaque photographie est utilisée une seule fois. Lorsque toutes les photos disponibles ont été placées, le document adopte une composition typographique.

== Les albums manquants ==
Dummy apparaît comme manquant uniquement pour vérifier cette fonction. Cette sélection de démonstration ne décrit pas votre compte. Sa pochette a été récupérée depuis Cover Art Archive avec l’identifiant exact du groupe de parutions MusicBrainz ; aucune édition possédée n’a été substituée. Le label Manquant reste visible.

Le moteur de mise en page garde les mêmes informations dans les quatre éditions. Il adapte la photographie au cadre, conserve les légendes de statut et réserve une section aux sources. Les crédits photographiques restent attachés aux images téléchargées. Les fichiers musicaux et leurs métadonnées ne sont pas modifiés.`,
  };
  delete report.artist.countryCode;
  delete report.artist.biographyCredit;
  report.relations = {
    memberships: { items: [], total: 0 },
    credit_contributions: { tracks: { items: [], total: 0 }, editions: { items: [], total: 0 } },
  };
  report.annotation = null;
  report.noteBlocks = [];
  report.albums = [];
  report.missing = [
    {
      artist: report.artist.reference,
      artist_name: "Portishead",
      release_group: "48140466-cff6-3222-bd55-63c27e43190d",
      title: "Dummy",
      year: 1994,
      set_aside: false,
      source: "musicbrainz",
      url: "https://musicbrainz.org/release-group/48140466-cff6-3222-bd55-63c27e43190d",
    },
  ];
  report.imageNotice = `Épreuve de contrôle sans données privées. ${value.photos.length} photographies publiques téléchargées. Le statut de l’album est simulé pour cette épreuve.`;
  report.imageCredits = value.photos.map(({ source, credit, licence }) => ({
    source,
    credit,
    licence,
  }));
  const images: ArtistReportImage[] = value.photos.map((photo) => ({
    reference: report.artist.reference,
    kind: photo.kind,
    source: photo.source,
    bytes: new Uint8Array(Buffer.from(photo.base64, "base64")),
  }));
  const cover = new Uint8Array(await readFile(join(folder, "dummy-cover.jpg")));
  await appendArtistReportMissingCovers(
    report,
    { nativeSession: "evidence", account: { role: "user" } } as AccountSession,
    () => true,
    true,
    images,
    async () => cover.slice().buffer,
  );
  return artistReportPdf(report, font, { edition, images, displayFont });
}
