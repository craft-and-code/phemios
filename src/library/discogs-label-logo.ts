import { createSignal } from "solid-js";
import { t } from "../i18n";
import type { AccountSession } from "./server";

export interface TemporaryDiscogsLogo {
  source: string;
  url: string;
}
interface CachedLogo extends TemporaryDiscogsLogo {
  owner: AccountSession;
  reference: string;
  expires: number;
  timer: ReturnType<typeof setTimeout>;
}
const [cache, setCache] = createSignal<readonly CachedLogo[]>([]);

/** Exact, session-bound lookup of a logo previously requested by an administrator. */
export function discogsLabelLogo(reference: string, owner: AccountSession | undefined) {
  return cache().find(
    (entry) => entry.owner === owner && entry.reference === reference && entry.expires > Date.now(),
  );
}

function remove(entry: CachedLogo) {
  clearTimeout(entry.timer);
  URL.revokeObjectURL(entry.url);
  setCache((entries) => entries.filter((logo) => logo !== entry));
}

/** Keep the restricted image in memory only and release its URL as soon as it expires. */
export function rememberDiscogsLabelLogo(
  reference: string,
  owner: AccountSession,
  source: string,
  value: unknown,
) {
  const preview = value as { bytes: unknown; mime: unknown; ttl_seconds: number } | null;
  if (
    !reference.startsWith("label:") ||
    !/^https:\/\/www\.discogs\.com\/label\/[1-9]\d*$/.test(source) ||
    !preview ||
    (preview.mime !== "image/png" && preview.mime !== "image/jpeg") ||
    !Array.isArray(preview.bytes) ||
    !preview.bytes.length ||
    preview.bytes.length > 192 * 1024 ||
    !preview.bytes.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255) ||
    !Number.isInteger(preview.ttl_seconds) ||
    preview.ttl_seconds < 1 ||
    preview.ttl_seconds > 3600
  )
    throw Error(t("Réponse d’Aède invalide pour ce logo."));
  const url = URL.createObjectURL(
    new Blob([Uint8Array.from(preview.bytes)], { type: preview.mime }),
  );
  const replaced = cache().find((entry) => entry.reference === reference && entry.owner === owner);
  if (replaced) remove(replaced);
  const oldest = cache().length >= 32 ? cache()[0] : undefined;
  if (oldest) remove(oldest);
  const ms = preview.ttl_seconds * 1000;
  const entry: CachedLogo = {
    url,
    source,
    reference,
    owner,
    expires: Date.now() + ms,
    timer: setTimeout(() => remove(entry), ms),
  };
  setCache((entries) => [...entries, entry]);
}
