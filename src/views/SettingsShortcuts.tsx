import { createResource } from "solid-js";
import { getRuntimeInfo } from "../platform/desktop";
import { SettingsShortcutsView } from "../components/SettingsShortcutsView";
import { songRecognitionEnabled } from "../library/track-recognition";
import { createShortcuts } from "../navigation/shortcuts";

export function SettingsShortcuts() {
  const settings = createShortcuts();
  const [runtime] = createResource(() => songRecognitionEnabled, getRuntimeInfo);
  return (
    <SettingsShortcutsView
      recognitionAvailable={runtime()?.capabilities?.includes("macos_shazam_v1") === true}
      value={settings.value()}
      error={settings.error()}
      onUpdate={settings.update}
      onReset={settings.reset}
    />
  );
}
