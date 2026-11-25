import { t } from "../i18n";
/** Uniform selection across the complete 50-row server windows, never only the resident page. */
export async function randomPageItem<T>(
  read: (offset: number) => Promise<{ total: number; items: readonly T[] }>,
  current: () => boolean,
  random = Math.random,
): Promise<T | undefined> {
  if (!current()) return;
  const first = await read(0);
  if (!current() || !first.total) return;
  const index = Math.floor(random() * first.total),
    offset = Math.floor(index / 50) * 50;
  const page = offset ? await read(offset) : first;
  if (!current()) return;
  if (page.total !== first.total || page.items[index - offset] === undefined)
    throw Error(t("La sélection a changé. Réessayez."));
  return page.items[index - offset];
}
