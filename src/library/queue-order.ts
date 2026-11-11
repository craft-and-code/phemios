import { t } from "../i18n";
/** Move one occurrence onto another's position; repeated track references stay distinct. */
export function moveQueueOccurrence(order: readonly number[], from: number, to: number): number[] {
  if (
    !order.length ||
    order.length > 4096 ||
    new Set(order).size !== order.length ||
    order.some((index) => !Number.isSafeInteger(index) || index < 0 || index >= 4096) ||
    !order.includes(from) ||
    !order.includes(to)
  )
    throw new Error(t("File de lecture invalide."));
  const result = [...order],
    source = result.indexOf(from),
    target = result.indexOf(to);
  result.splice(source, 1);
  result.splice(target, 0, from);
  return result;
}

/** Restore original logical occurrence indices, including repeated references and multiple albums. */
export function originalQueueOrder(order: readonly number[]): number[] {
  if (!order.length) return [];
  moveQueueOccurrence(order, order[0]!, order[0]!);
  return [...order].sort((a, b) => a - b);
}

/** The insertion edge follows edited list positions, never numeric occurrence ids. */
export function queueDropEdge(
  order: readonly number[],
  from: number | undefined,
  to: number | undefined,
): "before" | "after" | undefined {
  if (from === undefined || to === undefined || from === to) return;
  const source = order.indexOf(from),
    target = order.indexOf(to);
  if (source < 0 || target < 0) return;
  return source < target ? "after" : "before";
}

/** Existing browser shuffle policy: retain played/current occurrences and edit only the tail. */
export function shuffleQueueTail(
  order: readonly number[],
  current: number,
  enabled: boolean,
  random = Math.random,
): number[] {
  if (order.length) moveQueueOccurrence(order, order[0]!, order[0]!);
  const at = order.indexOf(current),
    head = order.slice(0, at + 1),
    tail = order.slice(at + 1);
  if (enabled)
    for (let i = tail.length - 1; i > 0; i--) {
      const n = random();
      if (!Number.isFinite(n) || n < 0 || n >= 1) throw Error(t("Ordre invalide."));
      const j = Math.floor(n * (i + 1));
      [tail[i], tail[j]] = [tail[j]!, tail[i]!];
    }
  else tail.sort((a, b) => a - b);
  return [...head, ...tail];
}
