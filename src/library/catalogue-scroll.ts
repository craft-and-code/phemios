import { createEffect, createSignal, untrack } from "solid-js";
import { t } from "../i18n";

/** Keep confirmed rows during an append. Scope changes retire all earlier pages. */
export function createCatalogueScroll<Page>(
  scope: () => object | undefined,
  offset: () => number,
  page: () => Page | undefined,
  merge: (previous: Page, next: Page) => Page | undefined,
) {
  const [saved, setSaved] = createSignal<{
    scope: object;
    offset: number;
    page: Page;
    error?: string;
  }>();
  const current = () => {
    const held = saved();
    return held?.scope === scope() ? held : undefined;
  };
  createEffect(() => {
    const key = scope(),
      at = offset(),
      next = page();
    if (!key || next === undefined) return;
    const previous = untrack(current);
    if (!at) {
      setSaved({ scope: key, offset: at, page: next });
    } else if (previous && at > previous.offset) {
      const joined = merge(previous.page, next);
      setSaved(
        joined === undefined
          ? { ...previous, error: t("Le catalogue a changé ; resynchronisez la bibliothèque.") }
          : { scope: key, offset: at, page: joined },
      );
    }
  });
  return {
    current: () => current()?.page,
    error: () => current()?.error ?? "",
  };
}

export function joinCatalogueRows<Row extends { reference: string }>(
  previous: readonly Row[],
  next: readonly Row[],
): Row[] | undefined {
  const seen = new Set(previous.map((row) => row.reference));
  return next.some((row) => seen.has(row.reference)) ? undefined : [...previous, ...next];
}
