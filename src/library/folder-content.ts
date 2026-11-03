import { t } from "../i18n";
import type { FolderRead } from "./folders";
/** The HTTP/native adapters share bounded original segments; paths are never input authority. */
export async function readFolderContent(
  read: FolderRead,
  id: string,
  signal: AbortSignal,
  current: () => boolean,
  maximum: number,
) {
  let offset = 0,
    revision: string | undefined,
    size: number | undefined,
    name: string | undefined;
  const chunks: Uint8Array[] = [];
  for (;;) {
    if (signal.aborted || !current()) throw Error(t("Lecture annulée : le contexte a changé."));
    const part = (await read("/api/me/v1/folders/content", {
      id,
      offset: String(offset),
      ...(revision ? { revision } : {}),
    })) as {
      id: unknown;
      name: unknown;
      revision: unknown;
      size: unknown;
      offset: unknown;
      bytes: unknown;
      nextOffset: unknown;
    };
    if (signal.aborted || !current()) throw Error(t("Lecture annulée : le contexte a changé."));
    if (
      !part ||
      part.id !== id ||
      part.offset !== offset ||
      typeof part.name !== "string" ||
      !part.name ||
      /[/\\]/.test(part.name) ||
      typeof part.revision !== "string" ||
      !/^[a-f0-9]{32}$/.test(part.revision) ||
      !Number.isSafeInteger(part.size) ||
      (part.size as number) < 0 ||
      !Array.isArray(part.bytes) ||
      part.bytes.length > 65536 ||
      part.bytes.some(
        (n: unknown) => !Number.isInteger(n) || (n as number) < 0 || (n as number) > 255,
      )
    )
      throw Error(t("Contenu de fichier invalide."));
    if ((part.size as number) > maximum)
      throw Error(t("Fichier trop volumineux pour cette opération."));
    if (revision && (part.revision !== revision || part.size !== size || part.name !== name))
      throw Error(t("Le fichier a changé. Actualisez le dossier."));
    revision = part.revision;
    size = part.size as number;
    name = part.name;
    const end = offset + part.bytes.length;
    if (
      end > size ||
      (end < size ? part.nextOffset !== end || end <= offset : part.nextOffset !== null)
    )
      throw Error(t("Contenu de fichier incomplet."));
    chunks.push(new Uint8Array(part.bytes));
    offset = end;
    if (part.nextOffset === null) break;
  }
  const bytes = new Uint8Array(offset);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return { name: name!, bytes };
}
/** Native/browser download destinations are selected outside the explorer component. */
export function downloadFolderBlob(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(
    new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/octet-stream" }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name.replace(/[/\\:\p{Cc}]/gu, "-").slice(0, 180);
  anchor.rel = "noopener";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
