import { previewFormat } from "../components/folder-browser/preview-format";
import { readFolderContent } from "./folder-content";
import type { FolderProvider, DirectoryRef, FolderPage } from "../components/folder-browser/model";
import { admitPage } from "../components/folder-browser/model";
import { t } from "../i18n";
export type FolderRead = (
  path: string,
  query?: Record<string, string>,
  method?: string,
  body?: unknown,
) => Promise<unknown>;
/** Explicit capability admission; an older running engine is never mistaken for an empty library. */
export async function readFolderRoots(
  read: FolderRead,
  current: () => boolean,
): Promise<DirectoryRef[]> {
  if (!current()) return [];
  const status = (await read("/api/v1/status")) as { capabilities?: unknown };
  if (!current()) return [];
  if (!Array.isArray(status?.capabilities) || !status.capabilities.includes("library_folders_v1"))
    throw Error(t("Mettez à jour puis redémarrez Aède pour parcourir les dossiers."));
  const value = (await read("/api/me/v1/folders")) as { roots?: unknown };
  if (!current()) return [];
  if (!Array.isArray(value?.roots) || value.roots.length > 4096)
    throw Error(t("Liste des dossiers invalide."));
  const seen = new Set<string>();
  return value.roots.map((raw: unknown) => {
    const r = raw as DirectoryRef;
    if (
      !r ||
      typeof r.id !== "string" ||
      !/^folder-[a-f0-9]{32}$/.test(r.id) ||
      r.rootId !== r.id ||
      typeof r.name !== "string" ||
      !r.name ||
      r.name.length > 4096 ||
      [...r.name].some(
        (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
      ) ||
      seen.has(r.id)
    )
      throw Error(t("Liste des dossiers invalide."));
    seen.add(r.id);
    return { id: r.id, rootId: r.rootId, name: r.name };
  });
}
/** The same owner-bound provider serves the real view and the presentation-only component. */
export function libraryFolderProvider(read: FolderRead, current: () => boolean): FolderProvider {
  return {
    async preview(entry, signal) {
      const format = previewFormat(entry.name);
      const image = format === "image";
      if (!format) throw Error(t("Aperçu indisponible pour ce fichier."));
      const file = await readFolderContent(
        read,
        entry.id,
        signal,
        current,
        (image ? 8 : 2) * 1024 * 1024,
      );
      if (image) {
        const extension = entry.name.split(".").at(-1)!.toLowerCase();
        const type =
          extension === "jpg" || extension === "jpeg" ? "image/jpeg" : `image/${extension}`;
        const url = URL.createObjectURL(new Blob([file.bytes], { type }));
        return { kind: "image", url, dispose: () => URL.revokeObjectURL(url) };
      }
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(file.bytes);
      } catch {
        throw Error(t("Ce fichier n’est pas un texte UTF-8 lisible."));
      }
      if (text.includes("\0")) throw Error(t("Ce fichier n’est pas un texte UTF-8 lisible."));
      if (/\.json$/i.test(file.name)) {
        try {
          text = JSON.stringify(JSON.parse(text), null, 2);
        } catch {
          /* Retain malformed JSON as inert original text. */
        }
      }
      return { kind: "text", text };
    },
    async list(rootId, id, cursor, signal) {
      const admit = () => {
        if (signal.aborted || !current())
          throw Error(t("Navigation annulée : le contexte a changé."));
      };
      admit();
      const page = (await read("/api/me/v1/folders", {
        id,
        ...(cursor ? { cursor } : {}),
      })) as FolderPage;
      admit();
      admitPage(page, rootId, id);
      return page;
    },
  };
}
/** Clipboard work starts within the user gesture, including WebKit's promised-Blob path. */
export async function copyFolderLocation(path: Promise<string>): Promise<void> {
  if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
    await navigator.clipboard.write([
      new ClipboardItem({ "text/plain": path.then((p) => new Blob([p], { type: "text/plain" })) }),
    ]);
  } else {
    const value = await path;
    if (!navigator.clipboard?.writeText) throw Error(t("Le presse-papiers est indisponible."));
    await navigator.clipboard.writeText(value);
  }
}
