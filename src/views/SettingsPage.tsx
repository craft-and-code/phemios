import { webEnabled, webMode } from "../web/runtime";
import { WebSettings } from "../web/WebSettings";
import { useLibrary } from "../library/context";
import type { createCollectionMenuChoices } from "../library/collection-menu-choices";
import { SettingsParental } from "./SettingsParental";
import { SettingsDiagnostics } from "./SettingsDiagnostics";
import { SettingsSharing } from "./SettingsSharing";
import { SettingsAbout } from "./SettingsAbout";
import { SettingsAede } from "./SettingsAede";
import { SettingsImports } from "./SettingsImports";
import { SettingsBackup } from "./SettingsBackup";
import { SettingsShortcuts } from "./SettingsShortcuts";
import { Feedback } from "../components/Feedback";
import { SettingsExcludedTracks } from "./SettingsExcludedTracks";
import { SettingsPlayback } from "./SettingsPlayback";
import { SettingsLanguage } from "./SettingsLanguage";
import { SettingsNavigation } from "./SettingsNavigation";
import type { createMenuPreferences } from "../navigation/menu-preferences";
import { SettingsTags } from "./SettingsTags";
import { t } from "../i18n";
import { createEffect, onCleanup, untrack, createSignal, For, Show } from "solid-js";
import { SettingsLibraries } from "./SettingsLibraries";
import { SettingsAccounts } from "./SettingsAccounts";
import { SettingsServices } from "./SettingsServices";
import { SettingsAppearance } from "./SettingsAppearance";
import { Icon } from "../components/Icon";
export function SettingsPage(props: {
  menu: ReturnType<typeof createMenuPreferences>;
  tab?: string;
  collectionChoices?: ReturnType<typeof createCollectionMenuChoices> | undefined;
}) {
  const library = useLibrary();
  const [tab, setTab] = createSignal(props.tab ?? "libraries");
  let tabList: HTMLDivElement | undefined;
  createEffect(() => {
    if (tab() === "navigation") untrack(() => void props.collectionChoices?.refresh());
  });
  createEffect(() => {
    if (props.tab) setTab(props.tab);
  });
  createEffect(() => {
    const id = tab();
    const row = tabList;
    const selected = row?.querySelector(`#settings-tab-${CSS.escape(id)}`);
    if (!row || !selected) return;
    const reveal = () => {
      const viewport = row.getBoundingClientRect();
      const item = selected.getBoundingClientRect();
      row.scrollLeft +=
        Math.min(0, item.left - viewport.left) + Math.max(0, item.right - viewport.right);
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(row);
    observer.observe(selected);
    reveal();
    onCleanup(() => observer.disconnect());
  });
  const tabs = [
    { icon: "library", id: "libraries", label: t("Bibliothèques") },
    { icon: "globe", id: "services", label: t("Sources externes") },
    { icon: "users", id: "accounts", label: t("Comptes") },
    { icon: "lock", id: "parental", label: t("Contrôle parental") },
    { icon: "terminal", id: "aede", label: "Aède" },
    { icon: "play", id: "playback", label: t("Lecture") },
    { icon: "excluded-tracks", id: "excluded-tracks", label: t("Titres exclus") },
    { icon: "tags", id: "tags", label: t("Étiquettes") },
    { icon: "language", id: "language", label: t("Langue") },
    { icon: "palette", id: "appearance", label: t("Couleurs et thèmes") },
    { icon: "menu", id: "navigation", label: t("Navigation") },
    { icon: "keyboard", id: "shortcuts", label: t("Raccourcis") },
    { icon: "download", id: "backup", label: t("Sauvegarde") },
    { icon: "upload", id: "imports", label: t("Imports") },
    { icon: "share", id: "sharing", label: t("Réseaux sociaux") },
    { icon: "diagnostic", id: "diagnostics", label: t("Diagnostic") },
    { icon: "help", id: "about", label: t("À propos") },
  ].filter(
    (item) =>
      !webEnabled() ||
      [
        "libraries",
        "language",
        "appearance",
        "navigation",
        "shortcuts",
        "backup",
        "about",
      ].includes(item.id) ||
      (webMode() === "personal" &&
        ["accounts", "parental", "aede", "tags", "excluded-tracks"].includes(item.id)),
  );
  return (
    <section class="page settings-page">
      <div
        ref={(element) => {
          tabList = element;
        }}
        class="settings-tabs"
        role="tablist"
        aria-orientation="horizontal"
        aria-label={t("Paramètres")}
        onKeyDown={(event) => {
          const ids = tabs.map((item) => item.id),
            index = ids.indexOf(tab());
          const next =
            event.key === "ArrowRight"
              ? (index + 1) % ids.length
              : event.key === "ArrowLeft"
                ? (index + ids.length - 1) % ids.length
                : event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? ids.length - 1
                    : undefined;
          if (next === undefined) return;
          event.preventDefault();
          setTab(ids[next]!);
          event.currentTarget
            .querySelectorAll<HTMLButtonElement>("[role=tab]")
            [next]?.focus({ preventScroll: true });
        }}
      >
        <For each={tabs}>
          {(item) => (
            <button
              type="button"
              role="tab"
              id={`settings-tab-${item.id}`}
              aria-selected={tab() === item.id}
              aria-controls="settings-panel"
              tabindex={tab() === item.id ? 0 : -1}
              onClick={() => setTab(item.id)}
            >
              <Icon name={item.icon} />
              {t(item.label)}
            </button>
          )}
        </For>
      </div>
      <div id="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${tab()}`}>
        <Show when={tab() === "libraries"}>
          <Show when={webEnabled()} fallback={<SettingsLibraries />}>
            <WebSettings />
          </Show>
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
          <SettingsNavigation menu={props.menu} collectionChoices={props.collectionChoices} />
        </Show>
        <Show when={tab() === "language"}>
          <SettingsLanguage />
        </Show>
        <Show when={tab() === "appearance"}>
          <SettingsAppearance />
        </Show>
        <Show when={tab() === "diagnostics"}>
          <SettingsDiagnostics />
        </Show>
        <Show when={tab() === "sharing"}>
          <SettingsSharing />
        </Show>
        <Show when={tab() === "about"}>
          <SettingsAbout />
        </Show>
        <Feedback message={library.savedSettings.status()} />
        <Feedback error message={library.savedSettings.error()} />
      </div>
    </section>
  );
}
