import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";
const capabilities = new WeakMap<AccountSession, Map<SourceId, Promise<readonly string[]>>>();
/** Capability snapshots follow immutable login instances, never just account names. */
export function sourceCapabilities(
  source: SourceId,
  owner: AccountSession,
): Promise<readonly string[]> {
  let sources = capabilities.get(owner);
  if (!sources) {
    sources = new Map();
    capabilities.set(owner, sources);
  }
  let held = sources.get(source);
  if (!held) {
    held = requestAede<{ capabilities?: string[] }>(
      "/api/v1/status",
      {},
      "GET",
      null,
      source,
      owner,
    )
      .then((status) => (Array.isArray(status.capabilities) ? status.capabilities : []))
      .catch((failure) => {
        sources.delete(source);
        throw failure;
      });
    sources.set(source, held);
  }
  return held;
}
/** Source feature snapshots share one immutable login lifetime. */
export async function supportsAlbumVisibility(
  reference: string,
  owner: AccountSession,
): Promise<boolean> {
  return (await sourceCapabilities(referenceSource(reference), owner)).includes(
    "album_track_visibility",
  );
}
/** The private query capability is separate from basic album-omission playback support. */
export async function supportsAlbumVisibilityQuery(
  source: SourceId,
  owner: AccountSession,
): Promise<boolean> {
  return (await sourceCapabilities(source, owner)).includes("album_track_visibility_query");
}
/** Album corrections remain unavailable for engines that cannot persist/apply them. */
export async function supportsAlbumDsp(reference: string, owner: AccountSession): Promise<boolean> {
  return (await sourceCapabilities(referenceSource(reference), owner)).includes(
    "album_dsp_profiles",
  );
}
/** Aède owns omissions and ordering. Older engines retain their advertised selection contract. */
export async function readPlaybackReference(
  reference: string,
  owner?: AccountSession,
  current = () => true,
  explicit?: string,
  disc?: number | null,
  preferred = true,
): Promise<unknown> {
  if (!current()) return;
  if (disc !== undefined && !owner) throw Error(t("Connectez-vous pour lire un CD de cet album."));
  if (!owner) return requestAede("/api/v1/presentation/playback", { ref: reference });
  const personal = await supportsAlbumVisibility(reference, owner);
  if (disc !== undefined) {
    const capabilities = await sourceCapabilities(referenceSource(reference), owner);
    if (!current()) return;
    if (!personal || !capabilities.includes("album_disc_playback"))
      throw Error(t("Mettez à jour puis redémarrez Aède pour lire un CD de cet album."));
  }
  const prefer =
    personal &&
    preferred &&
    reference.startsWith("release:") &&
    !explicit &&
    disc === undefined &&
    (await sourceCapabilities(referenceSource(reference), owner)).includes(
      "preferred_album_editions",
    );
  if (!current()) return;
  return requestAede(
    personal ? "/api/me/v1/presentation/playback" : "/api/v1/presentation/playback",
    {
      ref: reference,
      ...(personal && explicit ? { track: explicit } : {}),
      ...(prefer ? { preferred: "true" } : {}),
      ...(disc === undefined ? {} : { disc: String(disc ?? 0) }),
    },
    "GET",
    null,
    referenceSource(reference),
    owner,
  );
}
