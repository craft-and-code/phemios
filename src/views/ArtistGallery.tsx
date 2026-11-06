import { createMemo, onCleanup } from "solid-js";
import type { ArtistSlide } from "../components/ArtistSlideshow";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import {
  libraryFolderProvider,
  parseArtistFolderImages,
  type FolderRead,
} from "../library/folders";
import { referenceSource } from "../library/sources";
import { requestAede } from "../platform/desktop";
import { t } from "../i18n";

const route = "/api/me/v1/folders/artist-images";

/** The artist only selects its own inventory; the folder provider reads opaque entries. */
export function createArtistGallery(props: {
  reference: string;
  resident: readonly ArtistSlide[];
}) {
  const library = useLibrary();
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  const scope = createMemo(() => {
    const ref = props.reference,
      source = referenceSource(ref),
      owner = library.sessionFor(ref);
    const policy = library.parental.viewScope();
    return owner && library.parental.available(source) ? { ref, source, owner, policy } : false;
  });
  const read = createDiagnosticRead(scope, async (held, admission) => {
    const current = () => alive && scope() === held;
    const request: FolderRead = (path, query = {}, method = "GET", body = null) => {
      if (!current()) return Promise.reject(Error(t("Session invalide.")));
      return requestAede(path, query, method, body, held.source, held.owner);
    };
    const status = (await request("/api/v1/status")) as { capabilities?: unknown };
    if (!admission.current()) return;
    if (
      !Array.isArray(status?.capabilities) ||
      !status.capabilities.includes("artist_folder_images_v1")
    )
      throw Error(t("Mettez à jour puis redémarrez Aède pour voir les images des dossiers."));
    const result = parseArtistFolderImages(await request(route, { ref: held.ref }), held.ref);
    const provider = libraryFolderProvider(request, current);
    const slides = result.entries.map((entry): ArtistSlide => ({
      id: entry.id,
      title: entry.name,
      load: (signal) => provider.preview!(entry, signal),
    }));
    return { slides, partial: result.partial };
  });
  const slides = createMemo(() => {
    const folder = read.current()?.slides ?? [];
    return folder.length ? folder : props.resident;
  });
  const message = () =>
    read.error() ||
    (read.current()?.partial
      ? t("Certaines images des dossiers sont indisponibles ou trop volumineuses.")
      : "");
  return {
    slides,
    loading: read.loading,
    message,
    canOpen: () => slides().length > 0 || !!message(),
  };
}
