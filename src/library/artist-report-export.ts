import { createMemo, createEffect, on, onCleanup } from "solid-js";
import { useLibrary } from "./context";
import { referenceSource } from "./sources";
import { readArtistReport } from "./artist-report-read";
import { renderArtistReport } from "./artist-report-render";
import { biographyTarget } from "./biography-reading";
import { wikipediaArticle } from "../encyclopedia/wikipedia";
import { requestAede, downloadArtistPdf, readCachedBiography } from "../platform/desktop";
import { t, locale } from "../i18n";
import { appendArtistReportMissingCovers } from "./artist-report-missing-covers";
import {
  appendArtistReportImage,
  artistReportImageNotice,
  type ArtistReportImage,
  type ArtistReportEdition,
} from "./artist-report-editions";
import { readArtistReportOnlineImages } from "./artist-report-online-images";
import { readArtistReportImages } from "./artist-report-images";
import type { Artist } from "./types";
/** Capture the exact login/catalogue/artist for collection, worker rendering and native publication. */
export function createArtistReportExport(artist: () => Artist) {
  const library = useLibrary();
  const identity = createMemo(() => {
    const row = artist(),
      source = referenceSource(row.reference);
    return {
      artist: row,
      source,
      owner: library.sessionFor(row.reference),
      snapshot: library.publicSnapshot(source),
      policy: library.parental.viewScope(),
      language: locale(),
    };
  });
  let alive = true,
    active: AbortController | undefined;
  const cancel = () => {
    active?.abort();
    active = undefined;
  };
  createEffect(on(identity, cancel));
  onCleanup(() => {
    alive = false;
    cancel();
  });
  return {
    identity,
    cancel,
    available: () => !library.demo && !!identity().owner && !!identity().snapshot,
    async export(edition: ArtistReportEdition = "print", online = false) {
      const held = identity(),
        owner = held.owner,
        snapshot = held.snapshot;
      if (!owner || !snapshot) throw Error(t("Connectez-vous à Aède."));
      cancel();
      const operation = new AbortController();
      active = operation;
      const current = () => alive && identity() === held && !operation.signal.aborted;
      const check = () => {
        if (!current()) throw Error(t("Le catalogue ou le compte a changé ; relancez l’export."));
      };
      try {
        const report = await readArtistReport(
          held.artist,
          snapshot,
          (path, query) => requestAede(path, query, "GET", null, held.source, owner),
          current,
        );
        const target = biographyTarget(held.artist.biographyCredit?.url);
        if (target) {
          const cached = await readCachedBiography(target.language, target.title);
          check();
          if (cached !== null) {
            const article = wikipediaArticle(cached);
            if (article.language !== target.language) throw Error(t("Réponse Wikipédia invalide."));
            report.biography = article;
          }
        }
        check();
        const images: ArtistReportImage[] = [];
        if (edition !== "print") {
          const photos = online ? await readArtistReportOnlineImages(report, owner, current) : [];
          const local = await readArtistReportImages(report, owner, current);
          // Transfer only the selected gallery; unused local derivatives must not consume cover space.
          for (const image of photos.length
            ? photos
            : local.filter((image) => image.kind !== "cover"))
            appendArtistReportImage(images, image);
          await appendArtistReportMissingCovers(report, owner, current, online, images);
          let skipped = 0;
          for (const image of local.filter((image) => image.kind === "cover"))
            if (!appendArtistReportImage(images, image)) skipped++;
          if (skipped)
            artistReportImageNotice(
              report,
              t("La limite de taille du PDF empêche d’intégrer certains visuels."),
            );
        }
        check();
        const bytes = await renderArtistReport(report, operation.signal, edition, images);
        check();
        return await downloadArtistPdf(held.artist.reference, bytes, owner);
      } finally {
        if (active === operation) active = undefined;
      }
    },
  };
}
