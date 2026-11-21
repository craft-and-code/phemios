import { createMemo, type Accessor } from "solid-js";
import { createDiagnosticRead } from "./diagnostic-read";
import { parseLabelDetail, type LabelDetail } from "./labels";
import { requestAede } from "../platform/desktop";
import { referenceSource } from "./sources";
import type { PersonalSelectionSource } from "./personal-selection";
import type { PersonalKind } from "./personal-items";

/** Read only directly annotated label identities, sharing the catalogue's bounded request lane. */
export function createPersonalLabels(
  library: PersonalSelectionSource,
  options: {
    rated: boolean;
    kind: Accessor<PersonalKind>;
    minimum: Accessor<number>;
    maximum: Accessor<number>;
  },
  schedule: <T>(read: () => Promise<T>) => Promise<T>,
) {
  const owner = createMemo(() => {
    const source = library.source(),
      session = library.session();
    return session
      ? {
          source,
          session,
          snapshot: library.publicSnapshot?.(source),
          policy: library.parental?.viewScope(),
        }
      : false;
  });
  const references = createMemo(() => {
    const held = owner();
    if (!held || (options.kind() !== "all" && options.kind() !== "labels")) return "";
    const refs = Object.entries(library.annotations)
      .filter(
        ([ref, row]) =>
          ref.startsWith("label:") &&
          referenceSource(ref) === held.source &&
          (options.rated
            ? row?.rating != null &&
              row.rating >= options.minimum() &&
              row.rating <= options.maximum()
            : row?.loved),
      )
      .map(([ref]) => ref)
      .sort();
    return refs.length ? JSON.stringify(refs) : "";
  });
  return createDiagnosticRead(
    () => {
      const held = owner(),
        refs = references();
      return held && refs ? { held, refs } : false;
    },
    async ({ held, refs }, admission) => {
      const rows: LabelDetail[] = [];
      for (const reference of JSON.parse(refs) as string[]) {
        if (!admission.current()) return [];
        const row = await schedule(async () => {
          if (!admission.current()) return;
          const snapshot = held.snapshot;
          const cached =
            snapshot?.server === held.session.server &&
            snapshot.accountId === held.session.account.id
              ? snapshot.labels?.find((row) => row.reference === reference)
              : undefined;
          if (cached) return cached;
          const raw = await requestAede(
            "/api/v1/label",
            { ref: reference, ...(snapshot?.catalogueOnDemand ? { metadata_only: "true" } : {}) },
            "GET",
            null,
            held.source,
            held.session,
          );
          return parseLabelDetail(raw, reference);
        });
        if (!admission.current()) return [];
        if (row) rows.push(row);
      }
      return rows;
    },
    { retainWithin: ({ held }) => held },
  );
}
