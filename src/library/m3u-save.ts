import { t } from "../i18n";
import { referenceSource } from "./sources";
import { requestAede } from "../platform/desktop";
import type { M3UFile } from "../components/M3UExport";
/** Explicit library publication requires its server capability and the unchanged owner session. */
export async function saveLibraryM3U(
  release: string,
  name: string,
  isCurrent: () => boolean,
  includeExcluded = false,
  scope?: "album" | "artist" | "both",
): Promise<M3UFile | undefined> {
  const status = await requestAede<{ capabilities?: unknown }>(
    "/api/v1/status",
    {},
    "GET",
    null,
    referenceSource(release),
  );
  if (!isCurrent()) return;
  if (
    !Array.isArray(status?.capabilities) ||
    !status.capabilities.includes("library_m3u_publication")
  )
    throw new Error(
      t(
        "Ce serveur ne publie pas encore les M3U dans les dossiers Album et Artiste. Mettez à jour puis redémarrez Aède.",
      ),
    );
  if (includeExcluded && !status.capabilities.includes("m3u_track_visibility_override"))
    throw Error(t("Mettez à jour puis redémarrez Aède pour inclure les pistes exclues."));
  if (scope && !status.capabilities.includes("library_m3u_scope"))
    throw Error(t("Mettez à jour puis redémarrez Aède pour choisir le dossier du M3U."));
  const file = await requestAede<M3UFile>(
    "/api/me/v1/m3u",
    {},
    "POST",
    {
      release,
      name,
      library: true,
      ...(scope ? { library_scope: scope } : {}),
      ...(includeExcluded ? { include_hidden: true } : {}),
    },
    referenceSource(release),
  );
  if (!isCurrent()) return;
  if (
    !file ||
    typeof file.id !== "string" ||
    !file.id.startsWith("playlist-") ||
    typeof file.name !== "string" ||
    typeof file.filename !== "string" ||
    typeof file.content !== "string" ||
    !Array.isArray(file.library_files) ||
    file.library_files.length < 1 ||
    file.library_files.length > 2 ||
    !file.library_files.every((path) => typeof path === "string" && path.length > 0)
  )
    throw new Error(t("Publication M3U non confirmée par Aède."));
  return file;
}
