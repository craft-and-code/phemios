import "./DiagnosticControls.css";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { createEffect, createUniqueId, Show } from "solid-js";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
/** Props-only journal controls; no account data or file contents enter the view. */
export function DiagnosticControls(props: {
  available: boolean;
  incomplete?: boolean;
  busy?: boolean;
  action?: "export" | "clear" | "copy" | "";
  text?: string;
  live?: boolean;
  onLiveChange?: (value: boolean) => void;
  onCopy?: () => void;
  error?: string;
  message?: string;
  onExport: () => void;
  onClear: () => void;
}) {
  const heading = createUniqueId();
  let consoleElement: HTMLPreElement | undefined;
  let follow = true;
  createEffect(() => {
    void props.text;
    if (follow)
      queueMicrotask(() => {
        if (consoleElement?.isConnected) consoleElement.scrollTop = consoleElement.scrollHeight;
      });
  });
  return (
    <section class="settings-card" aria-labelledby={heading}>
      <h2 id={heading}>{t("Journaux de l’application")}</h2>
      <p>
        {t(
          "Journal local des appels Aède et de la lecture, conservé après redémarrage. Trois fichiers de 512 Kio maximum, sans envoi automatique.",
        )}
      </p>
      <p class="muted">
        {t(
          "L’export contient les versions, codes d’erreur, délais et états audio. Il exclut les identifiants, adresses de serveur, chemins, titres et contenus des requêtes.",
        )}
      </p>
      <Show when={!props.available}>
        <p class="notice">
          {t(
            "Le journal est indisponible. Mettez à jour Phémios ou vérifiez l’accès à son dossier de journaux.",
          )}
        </p>
      </Show>
      <Show when={props.incomplete}>
        <p class="notice">
          {t(
            "Certaines informations du journal n’ont pas pu être enregistrées. L’export indiquera cette limite.",
          )}
        </p>
      </Show>
      <div class="settings-actions">
        <Show when={props.onCopy}>
          <ActionButton
            icon="copy"
            disabled={!props.available || props.busy === true || !props.text}
            busy={props.action === "copy"}
            onClick={() => props.onCopy?.()}
          >
            {t("Copier le texte")}
          </ActionButton>
        </Show>
        <ActionButton
          icon="file-download"
          busy={props.busy === true && (!props.action || props.action === "export")}
          disabled={!props.available || props.busy === true}
          onClick={props.onExport}
        >
          {t("Exporter le diagnostic")}
        </ActionButton>
        <ActionButton
          icon="trash"
          busy={props.action === "clear"}
          disabled={!props.available || props.busy === true}
          onClick={props.onClear}
        >
          {t("Effacer le journal")}
        </ActionButton>
      </div>
      <Show when={props.text !== undefined}>
        <div class="diagnostic-console-heading">
          <h3>{t("Journal en direct")}</h3>
          <CheckboxRow
            checked={props.live === true}
            onChange={(event) => props.onLiveChange?.(event.currentTarget.checked)}
            disabled={!props.available}
          >
            {t("Afficher en direct")}
          </CheckboxRow>
        </div>
        <pre
          ref={(element) => {
            consoleElement = element;
          }}
          class="diagnostic-console"
          role="log"
          aria-live="off"
          aria-label={t("Journal en direct")}
          tabindex="0"
          onKeyDown={(event) => {
            if (event.key !== "Escape") event.stopPropagation();
          }}
          onScroll={() => {
            if (consoleElement)
              follow =
                consoleElement.scrollHeight -
                  consoleElement.scrollTop -
                  consoleElement.clientHeight <
                24;
          }}
        >
          <code>{props.text || t("Les prochains événements apparaîtront ici.")}</code>
        </pre>
        <p class="muted">
          {t(
            "Les 200 derniers événements sont affichés. Désactivez le direct pour figer le texte ; l’enregistrement continue.",
          )}
        </p>
      </Show>
      <Feedback error message={props.error ?? ""} />
      <Feedback message={props.message ?? ""} />
    </section>
  );
}
