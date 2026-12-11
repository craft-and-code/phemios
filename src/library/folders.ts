import { previewFormat } from "../components/folder-browser/preview-format";
import { readFolderContent } from "./folder-content";
import type {
  FolderProvider,
  DirectoryRef,
  FolderEntry,
  FolderPage,
} from "../components/folder-browser/model";
import { admitPage } from "../components/folder-browser/model";
import { t } from "../i18n";
export type FolderRead = (
  path: string,
  query?: Record<string, string>,
  method?: string,
  body?: unknown,
) => Promise<unknown>;

/** Admit the mixed-directory inventory without replacing Aède's opaque content selectors. */
export function parseArtistFolderImages(value: unknown, reference: string) {
  const list = value as { reference?: unknown; entries?: unknown; partial?: unknown };
  const invalid = () => Error(t("Liste des images de l’artiste invalide."));
  if (
    list?.reference !== reference ||
    !Array.isArray(list.entries) ||
    list.entries.length > 200 ||
    typeof list.partial !== "boolean"
  )
    throw invalid();
  const seen = new Set<string>();
  const entries = (list.entries as FolderEntry[]).map((entry) => {
    if (
      !entry ||
      typeof entry.id !== "string" ||
      entry.id.length > 8192 ||
      !/^folder-[a-f0-9]{32}\.(?:[a-f0-9]{2})+$/.test(entry.id) ||
      entry.rootId !== entry.id.split(".", 1)[0] ||
      typeof entry.parentId !== "string" ||
      seen.has(entry.id) ||
      entry.kind !== "image" ||
      typeof entry.name !== "string" ||
      previewFormat(entry.name) !== "image"
    )
      throw invalid();
    seen.add(entry.id);
    return entry;
  });
  return { entries, partial: list.partial };
}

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
        const data = file.bytes;
        const signature = (offset: number, text: string) =>
          Array.from(text).every((character, i) => data[offset + i] === character.charCodeAt(0));
        const format = signature(0, "\x89PNG")
          ? "png"
          : data[0] === 255 && data[1] === 216 && data[2] === 255
            ? "jpeg"
            : signature(0, "GIF8")
              ? "gif"
              : signature(0, "RIFF") && signature(8, "WEBP")
                ? "webp"
                : undefined;
        const type = format ? `image/${format}` : "";
        const url = URL.createObjectURL(new Blob([file.bytes], { type }));
        return {
          kind: "image",
          url,
          ...(format ? { imageFacts: { format, bytes: data.byteLength } } : {}),
          dispose: () => URL.revokeObjectURL(url),
        };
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
export { copyText as copyFolderLocation } from "../platform/clipboard";
