import { t } from "../i18n";

export type CollectionKindFilter = "all" | "smart" | "manual";

/** Older engines paginate before filtering. Assemble an owner-scoped filtered page from their listings. */
export async function readCollectionKindPage(
  kind: Exclude<CollectionKindFilter, "all">,
  query: Record<string, string>,
  read: (query: Record<string, string>) => Promise<unknown>,
  serverFilter: () => Promise<boolean>,
  current: () => boolean,
) {
  const supported = await serverFilter();
  if (!current()) return;
  if (supported) return read({ ...query, kind });

  const matched: unknown[] = [];
  const size = 50;
  let total: number | undefined;
  let publication: number | undefined;
  for (let offset = 0; total === undefined || offset < total; offset += size) {
    if (!current()) return;
    const page = (await read({ offset: String(offset), limit: String(size) })) as {
      items?: { kind?: string }[];
      total: number;
      offset?: number;
      scanned_at?: number;
    };
    if (!current()) return;
    if (
      !page ||
      !Number.isSafeInteger(page.total) ||
      page.total < 0 ||
      !Array.isArray(page.items) ||
      page.items.length !== Math.min(size, Math.max(0, page.total - offset)) ||
      (page.offset !== undefined && page.offset !== offset) ||
      (total !== undefined && (total !== page.total || publication !== page.scanned_at))
    )
      throw Error(t("Page Aède invalide."));
    total = page.total;
    publication = page.scanned_at;
    // Legacy definitions without a kind predate manual collections.
    matched.push(...page.items.filter((row) => (row?.kind ?? "smart") === kind));
  }
  const offset = Number(query.offset),
    limit = Number(query.limit);
  return { items: matched.slice(offset, offset + limit), total: matched.length, offset, limit };
}
