import { createSignal, For, Show } from "solid-js";
import {
  cadences,
  characters,
  hasDjChanges,
  lengths,
  placements,
  styles,
  topics,
  type DjSettings,
  type DjTopic,
} from "../dj/settings";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";
import { ChoiceSelect } from "./ChoiceSelect";
import { DjCharacterEditor } from "./DjCharacterEditor";
import { DjTestPanel, type DjTestProps } from "./DjTestPanel";
import { Feedback } from "./Feedback";

function DjChoice<T extends string>(props: {
  label: string;
  value: T;
  choices: Record<T, string>;
  onChange: (value: T) => void;
  disabled: boolean;
}) {
  return (
    <div class="dj-choice">
      <span>{props.label}</span>
      <ChoiceSelect
        label={props.label}
        value={props.value}
        disabled={props.disabled}
        options={(Object.keys(props.choices) as T[]).map((value) => ({
          value,
          label: t(props.choices[value]),
        }))}
        onChange={(value) => props.onChange(value as T)}
      />
    </div>
  );
}

/** DJ preferences and text preview, without native or account access. */
export function DjSettingsView(
  props: DjTestProps & {
    message: string;
    unreadable: boolean;
    storageError: string;
    onRestoreDefaults: () => void;
    onChange: (patch: Partial<DjSettings>) => void;
    onSave: () => void;
  },
) {
  const [resetCandidate, setResetCandidate] = createSignal<DjSettings>();
  const confirming = () => resetCandidate() === props.value;
  const topicIds = Object.keys(topics) as DjTopic[];
  const partnerChoices = () => [
    { value: "solo", label: t("En solo") },
    ...Object.entries(characters)
      .filter(([id]) => id !== props.value.character)
      .map(([value, label]) => ({ value, label: t(label) })),
  ];
  return (
    <section class="settings-card dj-settings">
      <p class="eyebrow">{t("DJ en cours de développement")}</p>
      <p class="muted">
        {t(
          "Testez le DJ en français, en solo ou en duo. La voix et les interventions automatiques viendront ensuite.",
        )}
      </p>
      <div class="dj-layout">
        <div>
          <h2>{t("Personnage et programmation")}</h2>
          <div class="dj-options">
            <DjChoice
              label={t("Personnage")}
              choices={characters}
              value={props.value.character}
              disabled={props.busy}
              onChange={(character) => props.onChange({ character })}
            />
            <div class="dj-choice">
              <span>{t("Partenaire d’antenne")}</span>
              <ChoiceSelect
                label={t("Partenaire d’antenne")}
                value={props.value.partner ?? "solo"}
                disabled={props.busy}
                options={partnerChoices()}
                onChange={(id) =>
                  props.onChange({
                    partner: id === "solo" ? null : (id as DjSettings["character"]),
                  })
                }
              />
            </div>
            <DjChoice
              label={t("Couleur musicale")}
              choices={styles}
              value={props.value.style}
              disabled={props.busy}
              onChange={(style) => props.onChange({ style })}
            />
            <DjChoice
              label={t("Durée de parole")}
              choices={lengths}
              value={props.value.length}
              disabled={props.busy}
              onChange={(length) => props.onChange({ length })}
            />
            <DjChoice
              label={t("Placement de la voix")}
              choices={placements}
              value={props.value.placement}
              disabled={props.busy}
              onChange={(placement) => props.onChange({ placement })}
            />
            <DjChoice
              label={t("Fréquence des interventions")}
              choices={cadences}
              value={props.value.cadence}
              disabled={props.busy}
              onChange={(cadence) => props.onChange({ cadence })}
            />
          </div>
          <DjCharacterEditor value={props.value} busy={props.busy} onChange={props.onChange} />
          <fieldset class="dj-topics" disabled={props.busy}>
            <legend>{t("Sujets à aborder")}</legend>
            <div class="dj-options">
              <For each={topicIds}>
                {(id) => (
                  <label class="check">
                    <input
                      type="checkbox"
                      checked={props.value.topics.includes(id)}
                      onChange={(event) => {
                        const checked = event.currentTarget.checked;
                        props.onChange({
                          topics: checked
                            ? [...props.value.topics, id]
                            : props.value.topics.filter((topic) => topic !== id),
                        });
                      }}
                    />
                    <span>{t(topics[id])}</span>
                  </label>
                )}
              </For>
            </div>
          </fieldset>
          <div class="settings-actions">
            <ActionButton
              icon="check"
              disabled={props.busy || confirming() || props.unreadable}
              onClick={props.onSave}
            >
              {t("Enregistrer")}
            </ActionButton>
            <ActionButton
              icon="undo"
              disabled={
                props.busy || confirming() || (!props.unreadable && !hasDjChanges(props.value))
              }
              onClick={() => setResetCandidate(props.value)}
            >
              {t("Réinitialiser les réglages DJ")}
            </ActionButton>
          </div>
          <Show when={confirming()}>
            <p role="status">
              {t(
                "Rétablir les réglages et les six caractères d’origine, et effacer toutes les consignes supplémentaires ? Cliquez ensuite sur Enregistrer pour conserver ces changements.",
              )}
            </p>
            <div class="settings-actions">
              <ActionButton
                disabled={props.busy}
                onClick={() => {
                  setResetCandidate(undefined);
                  props.onRestoreDefaults();
                }}
              >
                {t("Confirmer la réinitialisation")}
              </ActionButton>
              <ActionButton disabled={props.busy} onClick={() => setResetCandidate(undefined)}>
                {t("Annuler")}
              </ActionButton>
            </div>
          </Show>
          <Feedback inline message={props.message} />
          <Feedback inline persistent error message={props.storageError} />
        </div>
        <DjTestPanel {...props} />
      </div>
    </section>
  );
}
