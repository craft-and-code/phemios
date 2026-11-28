import { t } from "../i18n";
import { getRuntimeInfo, requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";
export const libraryToolsRoot = "/api/admin/v1/library-tools";
export interface CreditRow {
  id: string;
  artist: string;
  role: string;
  source: string;
  excluded: boolean;
  trusted: boolean;
  removable?: boolean;
  attributes: string[];
}
export interface CreditPage {
  reference: string;
  revision: string;
  total: number;
  offset: number;
  size: number;
  items: CreditRow[];
}
export interface MergePage {
  revision: string;
  items: { spelling: string; filed_as: string; pending_scan: boolean }[];
}
export interface DocumentPreview {
  ticket: number;
  kind: "account" | "backup" | "sources" | "rules";
  summary: Record<string, string | number | boolean>;
}
const invalid = () => new Error(t("Réponse d’administration Aède invalide."));
function object(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw invalid();
  return raw as Record<string, unknown>;
}
function text(raw: unknown, max = 4096): string {
  if (typeof raw !== "string" || raw.length > max) throw invalid();
  return raw;
}
function revision(raw: unknown): string {
  const value = text(raw);
  if (!/^[a-f\d]{16}$/i.test(value)) throw invalid();
  return value;
}
/** New native allowlists and native-only document transfer must be available before enabling administration. */
export async function requireLibraryTools(
  source: SourceId,
  owner: AccountSession,
  capability = "library_tools_v1",
) {
  if (owner.account.role !== "admin") throw Error(t("Droits administrateur nécessaires."));
  const [runtime, status] = await Promise.all([
    getRuntimeInfo(),
    requestAede<{ capabilities?: string[] }>("/api/v1/status", {}, "GET", null, source, owner),
  ]);
  if (!runtime.capabilities?.includes(capability))
    throw Error(
      t("Mettez à jour Phémios pour activer les outils d’administration de la bibliothèque."),
    );
  if (!status.capabilities?.includes(capability))
    throw Error(
      t("Mettez à jour Aède pour activer les outils d’administration de la bibliothèque."),
    );
}
export function parseCredits(raw: unknown, expected: string, offset = 0): CreditPage {
  const row = object(raw);
  if (
    row.reference !== expected ||
    row.offset !== offset ||
    row.size !== 200 ||
    !Number.isSafeInteger(row.total) ||
    Number(row.total) < 0 ||
    !Array.isArray(row.items) ||
    row.items.length > 200 ||
    row.items.length > Number(row.total)
  )
    throw invalid();
  const items = row.items.map((value) => {
    const item = object(value);
    const id = revision(item.id);
    if (
      typeof item.excluded !== "boolean" ||
      typeof item.trusted !== "boolean" ||
      (item.removable !== undefined && typeof item.removable !== "boolean") ||
      !Array.isArray(item.attributes) ||
      item.attributes.length > 100
    )
      throw invalid();
    return {
      id,
      artist: text(item.artist),
      role: text(item.role),
      source: text(item.source),
      excluded: item.excluded,
      trusted: item.trusted,
      removable: item.removable === true,
      attributes: item.attributes.map((v) => text(v)),
    };
  });
  return {
    reference: expected,
    revision: revision(row.revision),
    total: Number(row.total),
    offset,
    size: 200,
    items,
  };
}
export function parseMerges(raw: unknown): MergePage {
  const row = object(raw);
  if (!Array.isArray(row.items) || row.items.length > 10000) throw invalid();
  return {
    revision: revision(row.revision),
    items: row.items.map((value) => {
      const item = object(value);
      if (typeof item.pending_scan !== "boolean") throw invalid();
      return {
        spelling: text(item.spelling),
        filed_as: text(item.filed_as),
        pending_scan: item.pending_scan,
      };
    }),
  };
}
export function parseDocumentPreview(raw: unknown): DocumentPreview | null {
  if (raw === null) return null;
  const row = object(raw);
  if (
    !Number.isSafeInteger(row.ticket) ||
    Number(row.ticket) <= 0 ||
    !["account", "backup", "sources", "rules"].includes(String(row.kind))
  )
    throw invalid();
  const summary = object(row.summary);
  if (
    Object.keys(summary).length > 16 ||
    Object.values(summary).some(
      (value) =>
        typeof value !== "boolean" &&
        !(typeof value === "number" && Number.isSafeInteger(value) && value >= 0) &&
        !["replace", "preserve", "unreadable_preserved"].includes(String(value)),
    )
  )
    throw invalid();
  if (
    row.kind === "account" &&
    ["annotations", "playlists", "collections", "physical_items", "photos"].some(
      (key) => !Number.isSafeInteger(summary[key]) || Number(summary[key]) < 0,
    )
  )
    throw invalid();
  return {
    ticket: Number(row.ticket),
    kind: row.kind as DocumentPreview["kind"],
    summary: summary as DocumentPreview["summary"],
  };
}
export async function readEditableCredits(
  reference: string,
  owner: AccountSession,
  offset = 0,
  current: () => boolean = () => true,
) {
  const source = referenceSource(reference);
  await requireLibraryTools(source, owner);
  if (!current()) throw invalid();
  return parseCredits(
    await requestAede(
      `${libraryToolsRoot}/credits`,
      { ref: reference, offset: String(offset) },
      "GET",
      null,
      source,
      owner,
    ),
    reference,
    offset,
  );
}
/** Mutations are explicit, carry a last-read revision, and are never retried automatically. */
export async function editCredits(
  reference: string,
  owner: AccountSession,
  body: Record<string, unknown>,
) {
  const raw = object(
    await requestAede(
      `${libraryToolsRoot}/credits`,
      {},
      "POST",
      body,
      referenceSource(reference),
      owner,
    ),
  );
  if (raw.saved !== true) throw invalid();
}

/** Account backups need matching source/native support, independently of administrator privileges. */
export async function requireAccountBackup(source: SourceId, owner: AccountSession) {
  const [runtime, status] = await Promise.all([
    getRuntimeInfo(),
    requestAede<{ capabilities?: string[] }>("/api/v1/status", {}, "GET", null, source, owner),
  ]);
  if (
    !runtime.capabilities?.includes("account_backup_v1") ||
    !status.capabilities?.includes("account_backup_v1")
  )
    throw Error(t("Mettez à jour Aède et Phémios pour activer la sauvegarde personnelle."));
}
