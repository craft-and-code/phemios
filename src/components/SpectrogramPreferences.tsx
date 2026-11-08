import { createEffect, createSignal } from "solid-js";
import { createToolPreferences } from "../library/tool-preferences";
import {
  defaultSpectrogramSettings,
  parseSpectrogramSettings,
  type SpectrogramSettings,
} from "../library/spectrogram-settings";
import { SpectrogramPreferencesView } from "./SpectrogramPreferencesView";
/** Persist portable drawing preferences in the existing Aède-synchronized account profile. */
export function SpectrogramPreferences() {
  const prefs = createToolPreferences(),
    [draft, setDraft] = createSignal<SpectrogramSettings>(defaultSpectrogramSettings),
    [error, setError] = createSignal("");
  createEffect(() =>
    setDraft(parseSpectrogramSettings(prefs.value().spectrogram ?? defaultSpectrogramSettings)),
  );
  function save() {
    try {
      prefs.update({ spectrogram: parseSpectrogramSettings(draft()) });
      setError("");
    } catch (failure) {
      setError(String(failure));
    }
  }
  return (
    <SpectrogramPreferencesView
      value={draft()}
      onChange={setDraft}
      onSave={save}
      error={error() || prefs.error()}
    />
  );
}
