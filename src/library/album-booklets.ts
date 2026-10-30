import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
import { referenceSource } from "./sources";
/** Opaque document identity; native opening never accepts a catalog filesystem path. */
export interface AlbumBooklet {
  id: string;
  name: string;
  bytes: number;
}
/** Reject malformed listings and mismatched albums before exposing actions. */
export function decodeAlbumBooklets(value: unknown, reference: string): AlbumBooklet[] {
  const fail = () => new Error(t("Liste des livrets Aède invalide."));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw fail();
  const data = value as Record<string, unknown>;
  if (data.release !== reference || !Array.isArray(data.items) || data.items.length > 32)
    throw fail();
  const seen = new Set<string>();
  return data.items.map((value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw fail();
    const item = value as Record<string, unknown>;
    if (
      typeof item.id !== "string" ||
      !/^[a-f0-9]{16}$/.test(item.id) ||
      seen.has(item.id) ||
      typeof item.name !== "string" ||
      item.name.length > 1024 ||
      !item.name.toLowerCase().endsWith(".pdf") ||
      !Number.isSafeInteger(item.bytes) ||
      Number(item.bytes) < 0
    )
      throw fail();
    seen.add(item.id);
    return { id: item.id, name: item.name, bytes: Number(item.bytes) };
  });
}
/** Read only the selected account/source. Older engines simply do not offer this capability. */
export async function albumBooklets(
  reference: string,
  admission: { owner: AccountSession; current: () => boolean },
): Promise<AlbumBooklet[]> {
  const read = (path: string, query: Record<string, string> = {}) =>
    requestAede<unknown>(path, query, "GET", null, referenceSource(reference), admission.owner);
  if (!admission.current()) return [];
  const status = await read("/api/v1/status");
  if (!admission.current()) return [];
  if (
    !status ||
    typeof status !== "object" ||
    !Array.isArray((status as Record<string, unknown>).capabilities)
  )
    throw new Error(t("Liste des livrets Aède invalide."));
  if (!((status as Record<string, unknown>).capabilities as unknown[]).includes("album_booklets"))
    return [];
  const value = await read("/api/v1/booklets", { ref: reference });
  return admission.current() ? decodeAlbumBooklets(value, reference) : [];
}
