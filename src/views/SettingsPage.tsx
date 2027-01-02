import { useLibrary } from "../library/context";
import type { createCollectionMenuChoices } from "../library/collection-menu-choices";
import { SettingsParental } from "./SettingsParental";
import { SettingsSharing } from "./SettingsSharing";
import { SettingsAbout } from "./SettingsAbout";
import { SettingsAede } from "./SettingsAede";
import { SettingsImports } from "./SettingsImports";
import { SettingsBackup } from "./SettingsBackup";
import { SettingsShortcuts } from "./SettingsShortcuts";
import { createFreshStatus } from "../library/fresh-status";
import { Feedback } from "../components/Feedback";
import { SettingsExcludedTracks } from "./SettingsExcludedTracks";
import { SettingsPlayback } from "./SettingsPlayback";
import { SettingsLanguage } from "./SettingsLanguage";
import { SettingsNavigation } from "./SettingsNavigation";
import type { createMenuPreferences } from "../navigation/menu-preferences";
import { SettingsTags } from "./SettingsTags";
import { createEffect, onCleanup, untrack, createSignal, Show } from "solid-js";
import { SettingsLibraries } from "./SettingsLibraries";
import { SettingsAccounts } from "./SettingsAccounts";
import { SettingsAssistant } from "./SettingsAssistant";
import { SettingsDj } from "./SettingsDj";
import { SettingsServices } from "./SettingsServices";
import { SettingsAppearance } from "./SettingsAppearance";
import { SettingsTabs } from "../components/SettingsTabs";
export function SettingsPage(props: {
  menu: ReturnType<typeof createMenuPreferences>;
  tab?: string;
  collectionChoices?: ReturnType<typeof createCollectionMenuChoices> | undefined;
  onNavigationActive?: (active: boolean) => void;
}) {
  const library = useLibrary();
  const saved = createFreshStatus(library.savedSettings.status);
  const tabs = [
    { icon: "library", id: "libraries", label: "Bibliothèques" },
    { icon: "globe", id: "services", label: "Sources externes" },
    { icon: "sparkles", id: "ai", label: "IA" },
    { icon: "radio", id: "dj", label: "DJ" },
    { icon: "users", id: "accounts", label: "Comptes" },
    { icon: "lock", id: "parental", label: "Contrôle parental" },
    { icon: "terminal", id: "aede", label: "Aède" },
    { icon: "play", id: "playback", label: "Lecture" },
    { icon: "excluded-tracks", id: "excluded-tracks", label: "Pistes et vidéos exclues" },
    { icon: "tags", id: "tags", label: "Étiquettes" },
    { icon: "language", id: "language", label: "Langue et région" },
    { icon: "palette", id: "appearance", label: "Couleurs et thèmes" },
    { icon: "menu", id: "navigation", label: "Navigation" },
    { icon: "keyboard", id: "shortcuts", label: "Raccourcis" },
    { icon: "upload", id: "backup", label: "Sauvegarde" },
    { icon: "download", id: "imports", label: "Imports" },
    { icon: "share", id: "sharing", label: "Réseaux sociaux" },
    { icon: "help", id: "about", label: "À propos" },
  ];
  const availableTab = (id: string | undefined) =>
    tabs.find((item) => item.id === id)?.id ?? "libraries";
  const [tab, setTab] = createSignal(availableTab(props.tab));
  createEffect(() => {
    if (tab() !== "navigation") return;
    untrack(() => props.onNavigationActive?.(true));
    onCleanup(() => props.onNavigationActive?.(false));
  });
  createEffect(() => {
    setTab(availableTab(props.tab));
  });
  return (
    <section class="page settings-page">
      <SettingsTabs items={tabs} active={tab()} onActivate={setTab} panelId="settings-panel" />
      <div id="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${tab()}`}>
        <Show when={tab() === "libraries"}>
          <SettingsLibraries menu={props.menu.value()} />
        </Show>
        <Show when={tab() === "accounts"}>
          <SettingsAccounts />
        </Show>
        <Show when={tab() === "parental"}>
          <SettingsParental />
        </Show>
        <Show when={tab() === "services"}>
          <SettingsServices />
        </Show>
        <Show when={tab() === "ai"}>
          <SettingsAssistant />
        </Show>
        <Show when={tab() === "dj"}>
          <SettingsDj onConfigure={() => setTab("ai")} />
        </Show>
        <Show when={tab() === "aede"}>
          <SettingsAede />
        </Show>
        <Show when={tab() === "playback"}>
          <SettingsPlayback />
        </Show>
        <Show when={tab() === "excluded-tracks"}>
          <SettingsExcludedTracks />
        </Show>
        <Show when={tab() === "tags"}>
          <SettingsTags />
        </Show>
        <Show when={tab() === "imports"}>
          <SettingsImports />
        </Show>
        <Show when={tab() === "backup"}>
          <SettingsBackup />
        </Show>
        <Show when={tab() === "shortcuts"}>
          <SettingsShortcuts />
        </Show>
        <Show when={tab() === "navigation"}>
          <SettingsNavigation
            canEditFileTags={library.session()?.account.role === "admin"}
            menu={props.menu}
            collectionChoices={props.collectionChoices}
          />
        </Show>
        <Show when={tab() === "language"}>
          <SettingsLanguage />
        </Show>
        <Show when={tab() === "appearance"}>
          <SettingsAppearance />
        </Show>
        <Show when={tab() === "sharing"}>
          <SettingsSharing />
        </Show>
        <Show when={tab() === "about"}>
          <SettingsAbout />
        </Show>
        <Feedback message={saved()} />
        <Feedback error message={library.savedSettings.error()} />
      </div>
    </section>
  );
}
