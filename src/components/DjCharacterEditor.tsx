import { For, Show } from "solid-js";
import defaults from "../../core/src/dj_profiles.json";
import {
  characters,
  djInput,
  instructionLimit,
  profileLimit,
  type DjCharacter,
  type DjSettings,
} from "../dj/settings";
import { locale, t } from "../i18n";
import { ActionButton } from "./ActionButton";

// The same listener cue makes the presets comparable without priming the model.
const samples = {
  marceau: "Si on te demande, t’as insisté vingt minutes. J’ai quand même une réputation à tenir.",
  solange:
    "Oui. Comme quand on a déjà mis son manteau et qu’on reste encore un peu à parler sur le palier.",
  professor:
    "Oui. Tu sais ce que j’aime dans un rappel ? Pour une fois, c’est la salle qui donne le départ.",
  kid: "Allez, un. Et juste après, j’en ai un autre qui… Mince, j’ai déjà triché.",
  grumbler: "J’ai horreur des heures sup’. T’aurais pas la version longue, par hasard ?",
  zed: "Deux.",
} satisfies Record<DjCharacter, string>;

/** Edit either active host independently, keeping factory copy out of stored preferences. */
export function DjCharacterEditor(props: {
  value: DjSettings;
  busy: boolean;
  onChange: (patch: Partial<DjSettings>) => void;
}) {
  const active = () =>
    props.value.partner ? [props.value.character, props.value.partner] : [props.value.character];

  const examples = () =>
    active().filter((id) => !props.value.profiles[id] && !props.value.instructions[id]?.trim());
  const name = (id: DjCharacter) => t(characters[id]).split(" · ")[0]!;

  function change(field: "profiles" | "instructions", id: DjCharacter, text?: string) {
    const values = { ...props.value[field] };
    if (
      text === undefined ||
      (field === "profiles" && text === defaults[id][locale()]) ||
      (field === "instructions" && !text)
    )
      delete values[id];
    else values[id] = djInput(text);
    props.onChange({ [field]: values });
  }

  return (
    <>
      <For each={active()}>
        {(id) => (
          <label class="dj-text">
            {t("Consignes supplémentaires · {0}", name(id))}
            <textarea
              rows={3}
              maxLength={instructionLimit}
              placeholder={t("Par exemple, termine par une question et évite les slogans.")}
              disabled={props.busy}
              value={props.value.instructions[id] ?? ""}
              onInput={(event) => change("instructions", id, event.currentTarget.value)}
              onBlur={(event) => {
                if (event.currentTarget.value && !event.currentTarget.value.trim())
                  change("instructions", id);
              }}
            />
          </label>
        )}
      </For>
      <details class="dj-profile">
        <summary>{t("Caractère du DJ")}</summary>
        <p class="muted">
          {t(
            "Décrivez son attitude, son humour et sa façon de répondre. Testez vos changements avant de les enregistrer sur cet appareil.",
          )}
        </p>
        <For each={active()}>
          {(id) => {
            const label = () =>
              name(id).startsWith("Le ")
                ? t("Caractère du {0}", name(id).slice(3))
                : t("Caractère de {0}", name(id));
            const resetLabel = () =>
              name(id).startsWith("Le ")
                ? t("Rétablir le caractère du {0}", name(id).slice(3))
                : t("Rétablir le caractère de {0}", name(id));
            return (
              <div>
                <label class="dj-text">
                  {label()}
                  <textarea
                    rows={7}
                    maxLength={profileLimit}
                    disabled={props.busy}
                    value={props.value.profiles[id] ?? defaults[id][locale()]}
                    onInput={(event) => change("profiles", id, event.currentTarget.value)}
                    onBlur={(event) => {
                      if (!event.currentTarget.value.trim()) change("profiles", id);
                    }}
                  />
                </label>
                <ActionButton
                  class="profile-reset"
                  type="button"
                  disabled={props.busy || props.value.profiles[id] === undefined}
                  onClick={() => change("profiles", id)}
                >
                  {resetLabel()}
                </ActionButton>
              </div>
            );
          }}
        </For>
      </details>
      <Show when={examples().length}>
        <p class="dj-sample">
          <span class="muted">
            {examples().length === 1 ? t("Exemple de ton") : t("Exemples de ton")}
          </span>
          <span>{t("Vous — {0}", t("On en écoute encore un ?"))}</span>
          <For each={examples()}>
            {(id) => <span>{t("{0} — {1}", name(id), t(samples[id]))}</span>}
          </For>
        </p>
      </Show>
    </>
  );
}
