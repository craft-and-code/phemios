import { createEffect, createSignal, onCleanup } from "solid-js";
import type { useLibrary } from "../library/context";
import { requestAede } from "../platform/desktop";
import { demandPage } from "../library/catalogue-request";
import { parseTrackPage } from "../library/track-page";
import { parseAccountRadioFavourites } from "../radio/account-favourites";
import { validCollectionId } from "../navigation/collection-menu";
import { readLibrarySelection } from "../library/selection-read";
import { randomPageItem } from "./random-selection";
import type { HomeRandomKind } from "./settings";
import { referenceSource } from "../library/sources";
import { t } from "../i18n";
/** Explicit Home playback reuses the ordinary owner, policy and mixed-queue admission. */
export function createHomeRandom(
  library: ReturnType<typeof useLibrary>,
  kind: () => HomeRandomKind,
) {
  const [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  let generation = 0;
  createEffect(() => {
    library.session();
    library.source();
    library.parental.viewScope();
    generation++;
    setBusy(false);
    setError("");
  });
  onCleanup(() => generation++);
  async function play(animation: Promise<unknown>) {
    if (busy()) return;
    const owner = library.session(),
      source = library.source(),
      policy = library.parental.viewScope(),
      selected = kind(),
      ticket = ++generation;
    const current = () =>
      ticket === generation &&
      owner === library.session() &&
      source === library.source() &&
      policy === library.parental.viewScope();
    setBusy(true);
    setError("");
    try {
      await animation;
      if (!owner || !current()) return;
      const request = (path: string, query: Record<string, string> = {}) =>
        requestAede(path, query, "GET", null, source, owner);
      if (selected === "radio") {
        const rows = parseAccountRadioFavourites(await request("/api/me/v1/preferences"));
        if (!current()) return;
        if (!library.parental.radioAllowed())
          throw Error(t("L’accès aux radios est interdit pour ce compte."));
        const station = rows[Math.floor(Math.random() * rows.length)];
        if (!station) throw Error(t("Ajoutez une radio à vos favoris pour cette sélection."));
        await library.radio.start(station);
        return;
      }
      if (selected === "collection") {
        let total: number | undefined;
        const row = await randomPageItem(async (offset) => {
          const page = (await request("/api/me/v1/collections", {
            offset: String(offset),
            limit: "50",
          })) as { items: { id: string; name: string }[]; total: number; offset: number };
          if (
            !page ||
            !Array.isArray(page.items) ||
            !Number.isSafeInteger(page.total) ||
            page.total < 0 ||
            page.total > 2048 ||
            page.offset !== offset ||
            page.items.length !== Math.max(0, Math.min(50, page.total - offset)) ||
            page.items.some((row) => !validCollectionId(row.id) || typeof row.name !== "string")
          )
            throw Error(t("Page Aède invalide."));
          if (total !== undefined && total !== page.total)
            throw Error(t("La sélection a changé. Réessayez."));
          total = page.total;
          return page;
        }, current);
        if (!current()) return;
        if (!row) throw Error(t("Aucune collection disponible."));
        await library.player.readSelection(
          (admitted) =>
            readLibrarySelection(
              {
                key: row.id,
                collectionId: row.id,
                collection: row.name,
                title: row.name,
                detail: "",
                source,
              },
              owner,
              library.albums(),
              library.publicSnapshot(source)?.scannedAt,
              () => current() && admitted(),
            ),
          source,
        );
        return;
      }
      const snapshot = library.publicSnapshot(source);
      if (!snapshot) throw Error(t("Catalogue indisponible."));
      let trackRevision: unknown;
      const row =
        selected === "track"
          ? await randomPageItem(async (offset) => {
              const page = parseTrackPage(
                await request("/api/v1/presentation/tracks", {
                  offset: String(offset),
                  limit: "50",
                }),
                offset,
              );
              if (offset && trackRevision !== page.revision)
                throw Error(t("La sélection a changé. Réessayez."));
              trackRevision = page.revision;
              if (page.items.some((row) => referenceSource(row.reference) !== source))
                throw Error(t("Origines incompatibles."));
              if (page.scannedAt !== snapshot.scannedAt)
                throw Error(t("Le catalogue a changé ; resynchronisez la bibliothèque."));
              return page;
            }, current)
          : snapshot.catalogueOnDemand
            ? await randomPageItem(
                (offset) =>
                  demandPage(
                    selected === "album" ? "albums" : "artists",
                    source,
                    owner,
                    snapshot,
                    {},
                    offset,
                    50,
                  ),
                current,
              )
            : (() => {
                const rows = (selected === "album" ? library.albums() : library.artists()).filter(
                  (row) => referenceSource(row.reference) === source,
                );
                return rows[Math.floor(Math.random() * rows.length)];
              })();
      if (!current()) return;
      if (!row) throw Error(t("Aucun élément disponible pour cette sélection."));
      await library.player.startReference(row.reference);
    } catch (failure) {
      if (current()) setError(String(failure));
    } finally {
      if (current()) setBusy(false);
    }
  }
  return { play, busy, error };
}
