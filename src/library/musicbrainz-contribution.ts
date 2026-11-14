import { t } from "../i18n";
import { creditSourceLink, trackCreditDescription, type TrackCredit } from "./track-detail";

export type ContributionKind = "release" | "recording";
type Credit = Pick<TrackCredit, "source" | "name" | "credited_as" | "role" | "attributes">;

/** Send the browser to the editor for the exact public identity supplied by Aède. */
export function musicBrainzEditor(kind: ContributionKind, mbid: string | null | undefined) {
  const entity = creditSourceLink(kind, mbid ?? "");
  return entity ? `${entity}/${kind === "release" ? "edit-relationships" : "edit"}` : undefined;
}

const workRoles = new Set(["composer", "lyricist", "writer", "librettist"]);

/** Offer local evidence that is not already present verbatim in the published credits. */
export function musicBrainzCreditCandidates(credits: readonly Credit[]) {
  const label = (credit: Credit) =>
    `${credit.credited_as?.trim() || credit.name.trim()} — ${trackCreditDescription(credit)}`;
  const published = new Set(
    credits
      .filter((credit) => credit.source === "musicbrainz")
      .map((credit) => label(credit).toLowerCase()),
  );
  const candidates = new Map<string, string>();
  for (const credit of credits) {
    const role = credit.role.trim().toLowerCase();
    if (
      (credit.source !== "tags" && credit.source !== "manual") ||
      !credit.name.trim() ||
      !role ||
      role === "main" ||
      workRoles.has(role)
    )
      continue;
    const text = label(credit);
    if (!published.has(text.toLowerCase())) candidates.set(text.toLowerCase(), text);
  }
  return [...candidates.values()];
}

/** A local draft is copied explicitly and never included in the browser URL. */
export function musicBrainzEditNote(credits: readonly string[], source: string) {
  return [
    ...credits.map((credit) => `- ${credit}`),
    source.trim() && `${t("Source :")} ${source.trim()}`,
  ]
    .filter(Boolean)
    .join("\n");
}
