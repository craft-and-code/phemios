import { createMemo } from "solid-js";

/** Keep rendered rows alive when a catalogue response replaces their data objects. */
export function createKeyedRows<Row>(read: () => readonly Row[], key: (row: Row) => string) {
  const rows = createMemo(() => new Map(read().map((row) => [key(row), row])));
  return {
    keys: createMemo(() => [...rows().keys()]),
    row(reference: string) {
      const initial = rows().get(reference)!;
      return () => rows().get(reference) ?? initial;
    },
  };
}
