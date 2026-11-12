import { SettingsShortcutsView } from "../components/SettingsShortcutsView";
import { createShortcuts } from "../navigation/shortcuts";

export function SettingsShortcuts() {
  const settings = createShortcuts();
  return (
    <SettingsShortcutsView
      value={settings.value()}
      error={settings.error()}
      onUpdate={settings.update}
      onReset={settings.reset}
    />
  );
}
