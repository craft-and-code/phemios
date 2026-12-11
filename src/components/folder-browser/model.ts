import type { ImageFacts } from "../../library/detail-format";

export type EntryKind = "directory" | "audio" | "pdf" | "image" | "file" | "link";
export interface DirectoryRef {
  id: string;
  rootId: string;
  name: string;
}
export interface FolderEntry extends DirectoryRef {
  parentId: string;
  kind: EntryKind;
  size?: number;
  modified?: number;
  hidden?: boolean;
  readable?: boolean;
  details?: Readonly<Record<string, string>>;
}
export interface FolderPage {
  location: DirectoryRef & { trail: readonly DirectoryRef[] };
  entries: readonly FolderEntry[];
  revision: string;
  nextCursor: string | null;
}
/** The host supplies authorized opaque identities; this surface never opens filesystem paths. */
export interface FolderContent {
  kind: "text" | "image";
  text?: string;
  url?: string;
  imageFacts?: ImageFacts;
  dispose?: () => void;
}
export interface FolderProvider {
  preview?: (entry: FolderEntry, signal: AbortSignal) => Promise<FolderContent>;

  list(
    rootId: string,
    directoryId: string,
    cursor: string | null,
    signal: AbortSignal,
  ): Promise<FolderPage>;
}
export type SortKey = "name" | "modified" | "size" | "kind";
export type FolderAction = "open" | "play" | "append" | "reveal" | "copy-location" | "download";
export interface FolderRequest {
  action: FolderAction;
  location: DirectoryRef;
  entries: readonly FolderEntry[];
}
const collator = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });
/** Filtering applies only to loaded rows; absent sizes/dates stay unknown and sort last. */
export function visibleEntries(
  entries: readonly FolderEntry[],
  query: string,
  hidden: boolean,
  audio: boolean,
  sort: SortKey,
  reverse: boolean,
) {
  const text = query
    .trim()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
  return entries
    .filter(
      (e) =>
        (hidden || !e.hidden) &&
        (!audio || ["audio", "directory"].includes(e.kind)) &&
        e.name
          .normalize("NFD")
          .replace(/\p{Diacritic}/gu, "")
          .toLowerCase()
          .includes(text),
    )
    .sort((a, b) => {
      if ((a.kind === "directory") !== (b.kind === "directory"))
        return a.kind === "directory" ? -1 : 1;
      const av = sort === "name" ? a.name : sort === "kind" ? a.kind : a[sort];
      const bv = sort === "name" ? b.name : sort === "kind" ? b.kind : b[sort];
      if (av === undefined || bv === undefined)
        return av === bv ? collator.compare(a.name, b.name) : av === undefined ? 1 : -1;
      const value =
        typeof av === "number" && typeof bv === "number"
          ? av - bv
          : collator.compare(String(av), String(bv));
      return (
        (value || collator.compare(a.name, b.name) || collator.compare(a.id, b.id)) *
        (reverse ? -1 : 1)
      );
    });
}
export function selectEntries(
  current: readonly string[],
  visible: readonly string[],
  id: string,
  anchor: string | undefined,
  extend: boolean,
  toggle: boolean,
) {
  if (!visible.includes(id)) return [...current];
  if (extend && anchor && visible.includes(anchor)) {
    const a = visible.indexOf(anchor),
      b = visible.indexOf(id),
      range = visible.slice(Math.min(a, b), Math.max(a, b) + 1);
    return toggle ? [...new Set([...current, ...range])] : range;
  }
  if (toggle) return current.includes(id) ? current.filter((v) => v !== id) : [...current, id];
  return [id];
}
/** Validate pagination/identity coherence, without claiming to authorize native filesystem access. */
export function admitPage(
  page: FolderPage,
  rootId: string,
  id: string,
  previous?: FolderPage,
): void {
  const location = page?.location,
    trail = location?.trail;
  if (
    !location ||
    location.rootId !== rootId ||
    location.id !== id ||
    !Array.isArray(trail) ||
    !trail.length ||
    trail.length > 256 ||
    trail[0]?.id !== rootId ||
    trail.at(-1)?.id !== id ||
    trail.some((v) => v.rootId !== rootId) ||
    new Set(trail.map((v) => v.id)).size !== trail.length ||
    !Array.isArray(page.entries) ||
    page.entries.length > 200 ||
    typeof page.revision !== "string" ||
    !page.revision ||
    (page.nextCursor !== null &&
      (typeof page.nextCursor !== "string" || !page.nextCursor || page.nextCursor.length > 1024))
  )
    throw Error("Réponse de dossier incohérente.");
  const seen = new Set(previous?.entries.map((e) => e.id));
  for (const entry of page.entries) {
    if (
      !entry.id ||
      entry.id === id ||
      entry.rootId !== rootId ||
      entry.parentId !== id ||
      !entry.name ||
      !["directory", "audio", "pdf", "image", "file", "link"].includes(entry.kind) ||
      seen.has(entry.id) ||
      (entry.readable !== undefined && typeof entry.readable !== "boolean") ||
      (entry.size !== undefined && (!Number.isSafeInteger(entry.size) || entry.size < 0)) ||
      (entry.modified !== undefined && !Number.isFinite(new Date(entry.modified).getTime()))
    )
      throw Error("Entrée de dossier incohérente.");
    seen.add(entry.id);
  }
  if (
    previous &&
    (previous.revision !== page.revision ||
      previous.location.name !== location.name ||
      previous.location.trail.length !== trail.length ||
      previous.location.trail.some(
        (v, i) =>
          v.id !== trail[i]?.id || v.rootId !== trail[i]?.rootId || v.name !== trail[i]?.name,
      ))
  )
    throw Error("Le dossier a changé. Actualisez avant de continuer.");
  if ((previous?.entries.length ?? 0) + page.entries.length > 20000)
    throw Error("Limite de 20 000 éléments chargés atteinte.");
}
export const entryIcon = (kind: EntryKind) =>
  ({
    directory: "folder",
    audio: "playlist",
    pdf: "book",
    image: "image",
    file: "document",
    link: "external",
  })[kind];
export function sizeLabel(bytes: number | undefined): string {
  if (bytes === undefined) return "—";
  const units = ["o", "Kio", "Mio", "Gio", "Tio"];
  let n = bytes,
    i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${new Intl.NumberFormat("fr", { maximumFractionDigits: i ? 1 : 0 }).format(n)} ${units[i]}`;
}

/** Human-readable kinds shared by rows and inspector; unknown metadata is never inferred. */
export const entryKindLabel = (kind: EntryKind): string =>
  ({
    directory: "Dossier",
    audio: "Audio",
    pdf: "PDF",
    image: "Image",
    file: "Fichier",
    link: "Lien",
  })[kind];
