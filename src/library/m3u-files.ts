import { referenceSource, type SourceId } from "./sources";
import { t } from "../i18n";
import type { M3UFile } from "../components/M3UExport";
import { m3uTitles } from "./m3u-preview";
export type M3UKind = "files" | "exports";
export interface M3URow {
  id: string;
  name: string;
  track_count: number | null;
  path?: string;
  artwork?: { albums: string[]; album_count: number };
}
export interface M3UIssue {
  path: string | null;
  kind: "root_unavailable" | "path_unreadable";
  reason: "permission_denied" | "unavailable";
}
export interface M3UPageData {
  items: M3URow[];
  total: number;
  unavailable_roots: number;
  unreadable_directories: number;
  issues?: M3UIssue[];
}
function validId(value: unknown, kind: M3UKind): value is string {
  return (
    typeof value === "string" &&
    (kind === "files" ? /^m3u-file-[a-fA-F0-9]{64}$/ : /^playlist-[a-fA-F0-9]{64}$/).test(value)
  );
}
function text(value: unknown, maximum = 32768): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maximum &&
    !value.includes("\0")
  );
}
function count(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 0;
}
/** Optional artwork retains Aède’s exact source-owned albums; file rows never interpret entry paths. */
export function parseM3UPage(
  raw: unknown,
  offset: number,
  kind: M3UKind,
  source?: SourceId,
): M3UPageData {
  const page = raw as Record<string, unknown>;
  if (
    !page ||
    !Array.isArray(page.items) ||
    page.items.length > 50 ||
    !count(page.total) ||
    page.offset !== offset ||
    (page.items.length > 0 && page.total < offset + page.items.length)
  )
    throw Error(t("Page M3U Aède invalide."));
  const items = page.items.map((value) => {
    const row = value as Record<string, unknown>;
    if (
      !row ||
      !validId(row.id, kind) ||
      !text(row.name, 4096) ||
      !(row.track_count === null || count(row.track_count)) ||
      (kind === "files" && (!text(row.path) || row.track_count !== null))
    )
      throw Error(t("Page M3U Aède invalide."));
    let artwork: M3URow["artwork"];
    if (row.artwork !== undefined) {
      const art = row.artwork as Record<string, unknown> | null;
      if (
        !art ||
        !count(art.album_count) ||
        art.album_count < 1 ||
        art.album_count > 4096 ||
        !Array.isArray(art.albums) ||
        art.albums.length !== Math.min(4, art.album_count) ||
        !art.albums.every(
          (ref): ref is string =>
            text(ref, 32768) &&
            ref.startsWith("release:") &&
            ref.length > 8 &&
            (!source || referenceSource(ref) === source),
        ) ||
        new Set(art.albums).size !== art.albums.length
      )
        throw Error(t("Page M3U Aède invalide."));
      artwork = { albums: art.albums, album_count: art.album_count };
    }
    return {
      ...(artwork ? { artwork } : {}),
      id: row.id,
      name: row.name,
      track_count: row.track_count as number | null,
      ...(kind === "files" ? { path: row.path as string } : {}),
    };
  });
  if (
    new Set(items.map((row) => row.id)).size !== items.length ||
    (kind === "files" && (!count(page.unavailable_roots) || !count(page.unreadable_directories)))
  )
    throw Error(t("Page M3U Aède invalide."));
  let issues: M3UIssue[] | undefined;
  if (kind === "files" && page.issues !== undefined) {
    if (!Array.isArray(page.issues) || page.issues.length > 32)
      throw Error(t("Page M3U Aède invalide."));
    issues = page.issues.map((value) => {
      const issue = value as Record<string, unknown> | null;
      if (
        !issue ||
        !(issue.path === null || text(issue.path, 4096)) ||
        !(issue.kind === "root_unavailable" || issue.kind === "path_unreadable") ||
        !(issue.reason === "permission_denied" || issue.reason === "unavailable")
      )
        throw Error(t("Page M3U Aède invalide."));
      return { path: issue.path, kind: issue.kind, reason: issue.reason };
    });
  }
  return {
    ...(issues ? { issues } : {}),
    items,
    total: page.total,
    unavailable_roots: kind === "files" ? Number(page.unavailable_roots) : 0,
    unreadable_directories: kind === "files" ? Number(page.unreadable_directories) : 0,
  };
}
/** A detail must identify exactly the selected file; its text stays inert, including BOM/CRLF. */
export function parseM3UDetail(
  raw: unknown,
  id: string,
  kind: M3UKind,
): M3UFile & { titles: string[]; path?: string } {
  const row = raw as Record<string, unknown>;
  if (
    !row ||
    !validId(id, kind) ||
    row.id !== id ||
    !text(row.name, 4096) ||
    !text(row.filename, 4096) ||
    typeof row.content !== "string" ||
    (kind === "files" && (!text(row.path) || !count(row.track_count)))
  )
    throw Error(t("Contenu M3U invalide."));
  const titles = m3uTitles(row.content, kind === "files");
  if (kind === "files" && titles.length !== row.track_count)
    throw Error(t("Contenu M3U invalide."));
  return {
    id,
    name: row.name,
    filename: row.filename,
    content: row.content,
    titles,
    ...(kind === "files" ? { path: row.path as string } : {}),
  };
}

/** Name actual traversal failures; absent legacy diagnostics never invent a path or a permission verdict. */
export function m3uInventoryMessage(page: M3UPageData | undefined): string {
  if (!page || !(page.unavailable_roots || page.unreadable_directories)) return "";
  const counts = [
    page.unavailable_roots ? t("{0} dossier(s) indisponible(s)", page.unavailable_roots) : "",
    page.unreadable_directories ? t("{0} chemin(s) illisible(s)", page.unreadable_directories) : "",
  ]
    .filter(Boolean)
    .join(", ");
  const lines = [t("Inventaire M3U incomplet : {0}.", counts)];
  if (page.issues?.length) {
    for (const issue of page.issues)
      lines.push(
        t(
          "{0} — {1}",
          issue.path ?? t("Chemin non représentable"),
          issue.reason === "permission_denied" ? t("Accès refusé") : t("Indisponible ou illisible"),
        ),
      );
    if (page.unavailable_roots + page.unreadable_directories > page.issues.length)
      lines.push(t("D’autres erreurs ne sont pas détaillées."));
    lines.push(
      t("Vérifiez les droits d’accès ou la disponibilité de ces dossiers, puis actualisez."),
    );
  } else {
    lines.push(
      t(
        "Ce moteur Aède ne fournit pas les chemins concernés. Mettez-le à jour pour obtenir le détail.",
      ),
    );
  }
  return lines.join("\n");
}
