import { defaultDspSettings, type DspSettings } from "./audio-preferences";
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

/** A saved global choice is distinct from an album binding or proof of audible processing. */
export function hasCustomDspSettings(value: DspSettings, document: string | null): boolean {
  let resources = false;
  if (document) {
    try {
      const profile = JSON.parse(document) as Record<string, unknown>;
      resources =
        !!profile &&
        [
          "impulse",
          "render",
          "pre_downmix",
          "crossfeed_config",
          "room_corrections",
          "corrections",
        ].some((key) => profile[key] != null);
    } catch {
      /* Invalid saved documents are reported by the profile reader, not this badge. */
    }
  }
  return (
    resources ||
    value.normalize !== defaultDspSettings.normalize ||
    value.bass !== 0 ||
    value.treble !== 0 ||
    value.preamp !== 0 ||
    value.true_peak === true ||
    (value.crossfeed ?? 0) > 0 ||
    value.equalizer?.enabled === true
  );
}
