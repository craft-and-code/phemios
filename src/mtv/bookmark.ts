/** A public clip checkpoint contains no account, catalogue or provider URL. */
export interface MtvBookmark {
  id: string;
  position: number;
}
/** Accept only a finite position in the current, validated programme. */
export function readMtvBookmark(value: unknown, ids: readonly string[]): MtvBookmark | undefined {
  if (!value || typeof value !== "object") return;
  const row = value as Partial<MtvBookmark>;
  if (
    typeof row.id === "string" &&
    /^[A-Za-z0-9_-]{11}$/.test(row.id) &&
    ids.includes(row.id) &&
    typeof row.position === "number" &&
    Number.isFinite(row.position) &&
    row.position >= 0 &&
    row.position <= 604800
  )
    return { id: row.id, position: row.position };
}
