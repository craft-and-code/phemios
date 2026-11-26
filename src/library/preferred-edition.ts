import { invalidateCatalogueBrowse } from "./catalogue-request";
import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { sourceCapabilities } from "./album-visibility";
import type { AccountSession } from "./server";
import { referenceSource } from "./sources";
export interface PreferredEdition {
  reference: string;
  preferred: string | null;
  conflict?: boolean;
  comparison_available?: boolean;
  items: {
    reference: string;
    title: string;
    date: string | null;
    media: string | null;
    catalog_number: string | null;
    format?: string | null;
  }[];
}
/** Personal edition references are source-scoped; the engine alone decides group membership. */
export function parsePreferredEdition(raw: unknown, reference: string): PreferredEdition {
  const value = raw as PreferredEdition;
  if (
    !value ||
    value.reference !== reference ||
    !Array.isArray(value.items) ||
    !value.items.length ||
    value.items.length > 4096 ||
    !(value.preferred === null || typeof value.preferred === "string") ||
    (value.conflict !== undefined && typeof value.conflict !== "boolean") ||
    (value.conflict === true && value.preferred !== null) ||
    (value.comparison_available !== undefined && typeof value.comparison_available !== "boolean") ||
    new Set(value.items.map((row) => row?.reference)).size !== value.items.length ||
    value.items.some(
      (row) =>
        !row ||
        typeof row.reference !== "string" ||
        !row.reference.startsWith("release:") ||
        referenceSource(row.reference) !== referenceSource(reference) ||
        typeof row.title !== "string" ||
        (row.format != null && typeof row.format !== "string") ||
        [row.date, row.media, row.catalog_number].some(
          (text) => text !== null && typeof text !== "string",
        ),
    ) ||
    !value.items.some((row) => row.reference === reference) ||
    (value.preferred !== null && !value.items.some((row) => row.reference === value.preferred))
  )
    throw Error(t("Choix d’édition Aède invalide."));
  return value;
}
export async function readPreferredEdition(
  reference: string,
  owner: AccountSession,
): Promise<PreferredEdition | undefined> {
  const source = referenceSource(reference);
  if (!(await sourceCapabilities(source, owner)).includes("preferred_album_editions")) return;
  return parsePreferredEdition(
    await requestAede(
      "/api/me/v1/preferred-edition",
      { ref: reference },
      "GET",
      null,
      source,
      owner,
    ),
    reference,
  );
}
/** Persist only an explicit choice. Neither this write nor opening the selector starts playback. */
export async function savePreferredEdition(
  reference: string,
  preferred: string | null,
  owner: AccountSession,
) {
  const confirmed = parsePreferredEdition(
    await requestAede(
      "/api/me/v1/preferred-edition",
      { ref: reference },
      "PUT",
      { preferred },
      referenceSource(reference),
      owner,
    ),
    reference,
  );
  invalidateCatalogueBrowse();
  return confirmed;
}
export function editionChoices(value: PreferredEdition) {
  const labels = value.items.map((row) =>
    [row.title, row.date, row.format, row.media, row.catalog_number].filter(Boolean).join(" · "),
  );
  const items = value.items.map((row, i) => ({
    value: row.reference,
    label:
      labels.filter((label) => label === labels[i]).length > 1
        ? `${labels[i]} · ${row.reference.split("/").slice(-2).join("/")}`
        : labels[i]!,
  }));
  return [
    { value: "", label: t("Utiliser l’édition ouverte") },
    ...items.map((row) => ({
      ...row,
      label:
        items.filter((other) => other.label === row.label).length > 1
          ? `${row.label} · ${row.value}`
          : row.label,
    })),
  ];
}
