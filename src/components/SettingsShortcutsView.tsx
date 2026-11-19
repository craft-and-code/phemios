import { createUniqueId, For } from "solid-js";
import { t } from "../i18n";
import { keyBinding, type ShortcutAction, type Shortcuts } from "../navigation/shortcuts-policy";
import { Feedback } from "./Feedback";
import { Icon } from "./Icon";
/** Keyboard capture and labels are independent of account preference storage. */
export function SettingsShortcutsView(props: {
  recognitionAvailable?: boolean;
  value: Shortcuts;
  error: string;
  onUpdate: (action: ShortcutAction, binding: string) => void;
  onReset: () => void;
}) {
  const prefix = createUniqueId();
  const labels: Record<ShortcutAction, string> = {
    toggle: "Lecture / pause",
    stop: "Arrêter la lecture",
    previous: "Morceau précédent",
    next: "Morceau suivant",
    mute: "Couper / rétablir le son",
    search: "Recherche",
    advanced: "Recherche avancée",
    identify: "Identifier un morceau",
    playback: "Vue Lecture",
    settings: "Paramètres",
    queue: "Afficher ou masquer la liste de lecture",
  };
  const display = (binding: string) =>
    binding
      .replace("Mod", /Mac/.test(navigator.platform) ? "⌘" : "Ctrl")
      .replace(/Key([A-Z])/, "$1")
      .replace("Space", t("Espace"))
      .replace("ArrowLeft", "←")
      .replace("ArrowRight", "→")
      .replace("Comma", ",")
      .replaceAll("+", " + ");
  return (
    <section class="settings-card">
      <div class="section-heading">
        <h2>{t("Raccourcis clavier")}</h2>
        <button type="button" onClick={props.onReset}>
          {t("Réinitialiser")}
        </button>
      </div>
      <p class="muted">
        {t(
          "Cliquez sur un raccourci puis pressez les touches souhaitées. Utilisez Command sur Mac et Control sur Windows/Linux. Avec ce modificateur, le raccourci Recherche fonctionne aussi depuis un champ de saisie.",
        )}
      </p>
      <div class="shortcut-rows">
        <For
          each={(Object.keys(labels) as ShortcutAction[]).filter(
            (action) => action !== "identify" || props.recognitionAvailable,
          )}
        >
          {(action) => (
            <div class="shortcut-row">
              <label for={`${prefix}-${action}`}>{t(labels[action])}</label>
              <input
                readonly
                id={`${prefix}-${action}`}
                value={display(props.value[action])}
                placeholder={t("Désactivé")}
                onKeyDown={(event) => {
                  if (event.code === "Tab") return;
                  event.preventDefault();
                  const binding = keyBinding(event);
                  if (binding) props.onUpdate(action, binding);
                }}
              />
              <button
                type="button"
                class="icon-button quiet icon-close"
                title={t("Désactiver le raccourci")}
                aria-label={t("Désactiver le raccourci")}
                onClick={() => props.onUpdate(action, "")}
              >
                <Icon name="close" />
              </button>
            </div>
          )}
        </For>
      </div>
      <Feedback error message={props.error} />
    </section>
  );
}
