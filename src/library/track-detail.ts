import { referenceSource } from "./sources";
import { parseTrackVersions, type TrackVersions } from "./catalogue-relations";
import { parseDsdCapabilities, type DsdCapabilities } from "./dsd-capabilities";
import { t } from "../i18n";
import { record } from "./track-page";
import type { Track } from "./server";
import type { Artist } from "./types";
export interface TrackCredit {
  reference: string;
  name: string;
  role: string;
  source: string;
  credited_as?: string | null;
  attributes?: {
    id: string | null;
    name: string;
    value: string | null;
    credited_as: string | null;
  }[];
  began?: string | null;
  ended?: string | null;
  order?: number | null;
  source_id?: string | null;
}
/** Enrichment remains attributed evidence beside the local track credits. */
export interface ExternalTrackCredit extends Omit<TrackCredit, "reference"> {
  reference: string | null;
  artist_mbid: string;
  fetched_at: number;
  role_id: string | null;
  relation_id: string | null;
  work: { mbid: string; title: string; reference?: string | null } | null;
  contributor?: { reference: string } | null;
}
const labels: Readonly<Record<string, string>> = {
  main: "Artiste principal",
  instrument: "Instrument",
  performer: "Interprète",
  vocal: "Chant",
  vocals: "Chant",
  composer: "Compositeur",
  lyricist: "Parolier",
  producer: "Producteur",
  engineer: "Ingénieur du son",
  mixer: "Mixeur",
  mix: "Mixage",
  "mixing engineer": "Ingénieur de mixage",
  "recording engineer": "Ingénieur du son",
  mastering: "Mastering",
  "mastering engineer": "Ingénieur de mastering",
  "art direction": "Direction artistique",
  photography: "Photographie",
  illustration: "Illustration",
  arranger: "Arrangeur",
  keyboard: "Claviers",
  guitar: "Guitare",
  "bass guitar": "Basse",
  drums: "Batterie",
};
/** Known role labels are localized; source spellings, qualifiers and unknown roles remain intact. */
export function trackCreditDescription(credit: Pick<TrackCredit, "role" | "attributes">): string {
  const label = (name: string) => t(labels[name] ?? name);
  return [
    label(credit.role),
    ...(credit.attributes ?? []).map((a) => {
      const spelling =
        a.credited_as && a.credited_as !== a.name
          ? `${label(a.name)} (${a.credited_as})`
          : label(a.name);
      return a.value ? `${spelling}: ${a.value}` : spelling;
    }),
  ].join(" · ");
}
/** Only canonical MusicBrainz identifiers become external entity links. */
export function creditSourceLink(
  kind: "artist" | "release" | "work" | "recording" | "release-group",
  id: string,
): string | undefined {
  return /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)
    ? `https://musicbrainz.org/${kind}/${id}`
    : undefined;
}
/** Only an exact catalogue identity can open a Phémios artist page. */
export function trackCreditLink(credit: { reference: string | null }): string | undefined {
  return credit.reference ? `#/artist/${encodeURIComponent(credit.reference)}` : undefined;
}
const creditStatuses = [
  "unidentified",
  "waiting",
  "untrusted",
  "empty",
  "credited",
  "hidden",
] as const;
export type CreditStatus = (typeof creditStatuses)[number];
export interface CreditDetails {
  credits: TrackCredit[];
  external_credits?: ExternalTrackCredit[];
  credit_status?: CreditStatus;
}
export interface TrackDetail extends Track, CreditDetails {
  acoustic_identity?: AcousticIdentity;
  audio_features?: { profile: number; tempo_bpm: number | null; periodicity: number | null };
  release: string | null;
  recording?: string | null;
  disc_no: number | null;
  track_no: number | null;
  size: number;
  spectrum_available: boolean;
  properties: {
    codec: string;
    container: string;
    sample_rate: number | null;
    bit_depth: number | null;
    channels: number | null;
    bitrate_kbps: number | null;
    lossless: boolean | null;
    dsd?: DsdCapabilities | null;
  };
  tags: Record<string, string[]>;
  track_versions?: TrackVersions;
}
/** Use the track's own billing, which can differ from the album artist on compilations. */
export function trackMainArtists(
  credits: readonly TrackCredit[],
  albumArtist: Pick<Artist, "name" | "reference"> | undefined,
) {
  const artists = new Map<string, Pick<Artist, "name" | "reference">>();
  for (const credit of credits) {
    const name = credit.credited_as?.trim() || credit.name.trim();
    if (credit.role === "main" && name && !artists.has(credit.reference))
      artists.set(credit.reference, { reference: credit.reference, name });
  }
  return artists.size ? [...artists.values()] : albumArtist ? [albumArtist] : [];
}

/** Validate the attributed metadata returned by Aède's track detail, without inference. */
export function parseTrackDetail(value: unknown, reference: string): TrackDetail {
  const r = record(value),
    p = record(r.properties),
    tags = record(r.tags);
  const integer = (v: unknown) => v === null || (Number.isSafeInteger(v) && Number(v) >= 0);
  if (
    r.reference !== reference ||
    typeof r.title !== "string" ||
    !(
      r.release === null ||
      (typeof r.release === "string" &&
        r.release.startsWith("release:") &&
        referenceSource(r.release) === referenceSource(reference))
    ) ||
    !(
      r.recording === undefined ||
      r.recording === null ||
      (typeof r.recording === "string" &&
        r.recording.startsWith("recording:") &&
        referenceSource(r.recording) === referenceSource(reference))
    ) ||
    !integer(r.duration_ms) ||
    !integer(r.disc_no) ||
    !integer(r.track_no) ||
    !Number.isSafeInteger(r.size) ||
    Number(r.size) < 0 ||
    (r.lyrics_available !== undefined && typeof r.lyrics_available !== "boolean") ||
    (r.lyrics_synced != null && typeof r.lyrics_synced !== "boolean") ||
    typeof r.spectrum_available !== "boolean" ||
    !Array.isArray(r.analyses) ||
    !Array.isArray(r.credits) ||
    typeof p.codec !== "string" ||
    typeof p.container !== "string" ||
    ![p.sample_rate, p.bit_depth, p.channels, p.bitrate_kbps].every(integer) ||
    !(p.lossless === null || typeof p.lossless === "boolean") ||
    !Object.values(tags).every((v) => Array.isArray(v) && v.every((s) => typeof s === "string"))
  )
    throw new Error(t("Détail de piste invalide ; mettez à jour puis redémarrez Aède."));
  if (p.dsd !== undefined && p.dsd !== null) parseDsdCapabilities(p.dsd);
  validateCreditDetails(r, reference);
  parseTrackVersions(r.track_versions, reference);
  if (r.audio_features !== undefined) {
    const features = record(r.audio_features);
    if (
      !Number.isSafeInteger(features.profile) ||
      Number(features.profile) < 1 ||
      !(
        features.tempo_bpm === null ||
        (typeof features.tempo_bpm === "number" &&
          Number.isFinite(features.tempo_bpm) &&
          features.tempo_bpm >= 50 &&
          features.tempo_bpm <= 220)
      ) ||
      !(
        features.periodicity === null ||
        (typeof features.periodicity === "number" &&
          Number.isFinite(features.periodicity) &&
          features.periodicity >= 0 &&
          features.periodicity <= 1)
      ) ||
      (features.tempo_bpm === null) !== (features.periodicity === null)
    )
      throw Error(t("Caractéristiques audio Aède invalides."));
  }
  if (r.acoustic_identity !== undefined) parseAcousticIdentity(r.acoustic_identity);
  return r as unknown as TrackDetail;
}

/** Validate the same local and enriched credit rows for a recording or an edition. */
export function validateCreditDetails(r: Record<string, unknown>, owner?: string): void {
  const link = (value: unknown, kind: string) =>
    value === undefined ||
    value === null ||
    (typeof value === "string" &&
      value.startsWith(kind + ":") &&
      value.length > kind.length + 1 &&
      (owner === undefined || referenceSource(value) === referenceSource(owner)));
  const integer = (v: unknown) => v === null || (Number.isSafeInteger(v) && Number(v) >= 0);
  if (!Array.isArray(r.credits)) throw new Error(t("Crédit Aède invalide."));
  const validateCredit = (value: unknown, external: boolean) => {
    const c = record(value);
    if (
      !(
        (external && c.reference === null) ||
        (typeof c.reference === "string" && link(c.reference, "artist"))
      ) ||
      ![c.name, c.role, c.source].every((v) => typeof v === "string") ||
      ![c.credited_as, c.began, c.ended, c.source_id].every(
        (v) => v === undefined || v === null || typeof v === "string",
      ) ||
      !(c.order === undefined || integer(c.order)) ||
      !(
        c.attributes === undefined ||
        (Array.isArray(c.attributes) &&
          c.attributes.every((v: unknown) => {
            const a = record(v);
            return (
              typeof a.name === "string" &&
              [a.id, a.value, a.credited_as].every((v) => v === null || typeof v === "string")
            );
          }))
      )
    )
      throw new Error(t("Crédit Aède invalide."));
    if (external) {
      const work = c.work === null ? null : record(c.work);
      const contributor = c.contributor == null ? null : record(c.contributor);
      if (
        typeof c.artist_mbid !== "string" ||
        !Array.isArray(c.attributes) ||
        !Number.isSafeInteger(c.fetched_at) ||
        Number(c.fetched_at) < 0 ||
        ![c.role_id, c.relation_id].every((v) => v === null || typeof v === "string") ||
        (contributor !== null &&
          (typeof contributor.reference !== "string" || !link(contributor.reference, "artist"))) ||
        (work !== null &&
          !(
            typeof work.mbid === "string" &&
            typeof work.title === "string" &&
            link(work.reference, "work")
          ))
      )
        throw new Error(t("Crédit Aède invalide."));
    }
  };
  for (const value of r.credits) validateCredit(value, false);
  if (r.external_credits !== undefined) {
    if (!Array.isArray(r.external_credits)) throw new Error(t("Crédit Aède invalide."));
    for (const value of r.external_credits) validateCredit(value, true);
  }
  if (r.credit_status !== undefined && !creditStatuses.some((status) => status === r.credit_status))
    throw new Error(t("Crédit Aède invalide."));
}
import { parseAcousticIdentity, type AcousticIdentity } from "./catalogue-evidence";
