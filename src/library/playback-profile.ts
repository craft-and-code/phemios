import { interfaceProfileIdentity } from "./account-preferences";
const prefix = "phemios.renderer-dsp-profile.v1:";
const key = () => prefix + encodeURIComponent(interfaceProfileIdentity().owner ?? "device");
/** Opaque renderer resource state stays local; account preferences have an 8 KiB entry budget. */
export function readPlaybackProfile(): string | null {
  return localStorage.getItem(key());
}
/** Native validation precedes writes. This key is never part of account preference projection. */
export function writePlaybackProfile(document: string | null) {
  const name = key();
  if (document !== null) localStorage.setItem(name, document);
  else if (localStorage.getItem(name) !== null) localStorage.removeItem(name);
}
