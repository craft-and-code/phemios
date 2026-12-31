import { createEffect, Show } from "solid-js";
import {
  characters,
  djInput,
  type DjPreviewContext,
  type DjTurn,
  type DjSettings,
  type DjTrack,
} from "../dj/settings";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";
import { ChoiceSelect } from "./ChoiceSelect";
import { Feedback } from "./Feedback";

/** Text preview inputs stay separate from the saved DJ settings. */
export interface DjTestProps {
  value: DjSettings;
  model?: string | undefined;
  supported: boolean;
  loading: boolean;
  busy: boolean;
  queue?: { current: DjTrack; next?: DjTrack } | undefined;
  programme: DjPreviewContext["kind"];
  listener: string;
  turns: readonly DjTurn[];
  error: string;
  onConfigure: () => void;
  onProgramme: (kind: DjPreviewContext["kind"]) => void;
  onListener: (value: string) => void;
  onPreview: () => void;
  onReset: () => void;
}

/** Present the last three exchanges with the newest take in view. */
export function DjTestPanel(props: DjTestProps) {
  const enabled = () =>
    props.supported &&
    !!props.model &&
    !props.loading &&
    !props.busy &&
    (props.programme === "fictional" || !!props.queue);
  const transcript = () =>
    props.turns
      .map(({ listener, script }) => {
        const line = props.value.partner
          ? script
          : t("{0} — {1}", t(characters[props.value.character]).split(" · ")[0], script);
        return listener ? t("Vous — {0}", listener) + "\n" + line : line;
      })
      .join("\n\n");
  let output!: HTMLTextAreaElement;
  createEffect(() => {
    output.value = transcript();
    output.scrollTop = output.scrollHeight;
  });
  return (
    <div class="dj-test">
      <h2>{t("Tester le DJ")}</h2>
      <div class="dj-choice">
        <span>{t("Contexte de l’essai")}</span>
        <ChoiceSelect
          label={t("Contexte de l’essai")}
          options={[
            { value: "fictional", label: t("Programme fictif") },
            { value: "queue", label: t("Lecture en cours") },
          ]}
          value={props.programme}
          disabled={props.busy}
          onChange={(kind) => props.onProgramme(kind === "queue" ? kind : "fictional")}
        />
      </div>
      <Show
        when={props.programme === "queue"}
        fallback={
          <p class="muted">
            {t("De Signal 87 à Lignes de fuite, avec des données fictives pour les sujets cochés.")}
          </p>
        }
      >
        <Show
          when={props.queue}
          fallback={
            <p class="muted">
              {t("Lancez un titre de la bibliothèque pour tester avec la file de lecture.")}
            </p>
          }
        >
          {(queue) => (
            <>
              <p class="muted">
                {t(
                  "Seuls les titres et les artistes affichés sont utilisés. Les sujets cochés servent au programme fictif.",
                )}
              </p>
              <ul class="dj-preview-tracks">
                <li>{t("En cours : {0} — {1}", queue().current.title, queue().current.artist)}</li>
                <Show when={queue().next}>
                  {(next) => <li>{t("Ensuite : {0} — {1}", next().title, next().artist)}</li>}
                </Show>
              </ul>
            </>
          )}
        </Show>
      </Show>
      <Show when={props.model}>
        {(model) => (
          <p class="muted dj-context">
            {t(
              "À chaque génération, {0} reçoit le contexte affiché, le profil et les consignes de chaque DJ actif, votre message et jusqu’à trois échanges précédents.",
              model(),
            )}
          </p>
        )}
      </Show>
      <Show when={!props.loading && props.supported && !props.model}>
        <p>
          <a href="#/settings/ai" onClick={props.onConfigure}>
            {t("Configurer un modèle dans l’onglet IA")}
          </a>
        </p>
      </Show>
      <Show when={!props.loading && !props.supported && !props.error}>
        <p>{t("La génération DJ nécessite une version compatible de l’application desktop.")}</p>
      </Show>
      <label class="dj-text">
        {t("Texte du DJ")}
        <textarea
          ref={(element) => {
            output = element;
          }}
          rows={8}
          readOnly
          placeholder={t("Les répliques apparaîtront ici.")}
        />
      </label>
      <label class="dj-text">
        {t("Votre message au DJ (facultatif)")}
        <textarea
          rows={2}
          maxLength={400}
          placeholder={t("Pourquoi ce morceau après le précédent ?")}
          value={props.listener}
          disabled={props.busy}
          onInput={(event) => props.onListener(djInput(event.currentTarget.value))}
        />
      </label>
      <div class="annotation-edit-actions">
        <ActionButton
          class="primary"
          icon="sparkles"
          disabled={!enabled()}
          busy={props.busy}
          onClick={props.onPreview}
        >
          {props.busy ? t("Génération du texte…") : t("Générer le texte")}
        </ActionButton>
        <ActionButton
          disabled={props.busy || (!props.turns.length && !props.listener)}
          onClick={props.onReset}
        >
          {t("Effacer l’échange")}
        </ActionButton>
      </div>
      <Feedback inline persistent error message={props.error} />
    </div>
  );
}
