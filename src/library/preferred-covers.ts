import { createMemo } from "solid-js";
import { createDiagnosticRead } from "./diagnostic-read";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";
import { t } from "../i18n";
export function parsePreferredCovers(raw: unknown, source: SourceId): ReadonlyMap<string, string> {
  const rows = (raw as { items?: { reference: string; preferred: string }[] } | null)?.items;
  if (!Array.isArray(rows) || rows.length > 16384)
    throw Error(t("Pochettes préférées Aède invalides."));
  const map = new Map<string, string>();
  for (const row of rows) {
    if (
      !row ||
      ![row.reference, row.preferred].every(
        (ref) =>
          typeof ref === "string" && ref.startsWith("release:") && referenceSource(ref) === source,
      ) ||
      row.reference === row.preferred ||
      map.has(row.reference)
    )
      throw Error(t("Pochettes préférées Aède invalides."));
    map.set(row.reference, row.preferred);
  }
  if ([...map.values()].some((ref) => map.has(ref)))
    throw Error(t("Pochettes préférées Aède invalides."));
  return map;
}
type Scope = { owner: AccountSession; revision: string; stamp: string; policy: unknown };
/** Account-private aliases point to ordinary exact-edition public cache keys. */
export function createPreferredCovers(
  scope: (source: SourceId) => Scope | false,
  read: (source: SourceId, owner: AccountSession) => Promise<unknown>,
) {
  const records = Object.fromEntries(
    (["local", "server"] as const).map((source) => {
      const identity = createMemo(() => scope(source), undefined, {
        equals: (a, b) =>
          a === b ||
          (!!a &&
            !!b &&
            a.owner === b.owner &&
            a.revision === b.revision &&
            a.stamp === b.stamp &&
            a.policy === b.policy),
      });
      return [
        source,
        createDiagnosticRead(identity, async ({ owner }) =>
          parsePreferredCovers(await read(source, owner), source),
        ),
      ];
    }),
  ) as Record<
    SourceId,
    ReturnType<typeof createDiagnosticRead<Scope, ReadonlyMap<string, string>>>
  >;
  return {
    reference: (ref: string, kind: string) =>
      kind === "cover" ? (records[referenceSource(ref)].current()?.get(ref) ?? ref) : ref,
    entries: () =>
      (["local", "server"] as const).flatMap((source) => [
        ...(records[source].current()?.entries() ?? []),
      ]),
    async refresh(source: SourceId) {
      await records[source].refetchAfterWrite();
      const failure = records[source].error();
      if (failure) throw Error(failure);
    },
    error: () =>
      (["local", "server"] as const)
        .map((source) => records[source].error())
        .filter(Boolean)
        .join("\n"),
  };
}
