/** An indexed window and the explicitly aligned card, retained for one navigation entry. */
export interface CataloguePosition {
  key: string;
  offset: number;
  letter?: string;
  reference?: string;
  alignLetter?: boolean;
}

export const CATALOGUE_RENDER_SIZE = 150;
export const CATALOGUE_PAGE_SIZE = 50;
export const CATALOGUE_APPEND_SIZE = 200;
export const CATALOGUE_PREFETCH_LIMIT = CATALOGUE_PAGE_SIZE + CATALOGUE_APPEND_SIZE;

/** Start with a small window, then use the full bounded batch for subsequent reads. */
export function scrollCatalogueLimit(relativeOffset: number): number {
  return relativeOffset > 0 ? CATALOGUE_APPEND_SIZE : CATALOGUE_PAGE_SIZE;
}
