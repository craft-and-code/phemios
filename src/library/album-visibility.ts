import { requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
import { referenceSource } from "./sources";
const capabilities = new WeakMap<AccountSession, Promise<boolean>>();
/** Capability snapshots follow immutable login instances, never just account names. */
export function supportsAlbumVisibility(
  reference: string,
  owner: AccountSession,
): Promise<boolean> {
  let held = capabilities.get(owner);
  if (!held) {
    held = requestAede<{ capabilities?: string[] }>(
      "/api/v1/status",
      {},
      "GET",
      null,
      referenceSource(reference),
      owner,
    )
      .then((status) => status.capabilities?.includes("album_track_visibility") === true)
      .catch((failure) => {
        capabilities.delete(owner);
        throw failure;
      });
    capabilities.set(owner, held);
  }
  return held;
}
/** Aède owns omissions and ordering. Older engines retain their advertised selection contract. */
export async function readPlaybackReference(
  reference: string,
  owner?: AccountSession,
  current = () => true,
  explicit?: string,
): Promise<unknown> {
  if (!current()) return;
  if (!owner) return requestAede("/api/v1/presentation/playback", { ref: reference });
  const personal = await supportsAlbumVisibility(reference, owner);
  if (!current()) return;
  return requestAede(
    personal ? "/api/me/v1/presentation/playback" : "/api/v1/presentation/playback",
    { ref: reference, ...(personal && explicit ? { track: explicit } : {}) },
    "GET",
    null,
    referenceSource(reference),
    owner,
  );
}
