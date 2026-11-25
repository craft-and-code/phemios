import { Show, createSignal, createUniqueId, onMount } from "solid-js";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { t } from "../i18n";
import { ChoiceSelect } from "./ChoiceSelect";
import { RefreshButton } from "./RefreshButton";
import { Feedback } from "./Feedback";
import type { createOutputProfiles } from "../library/output-profiles";
export function OutputProfilesView(props: {
  model: ReturnType<typeof createOutputProfiles>;
  disabled: boolean;
  compact?: boolean;
}) {
  const [name, setName] = createSignal("");
  const id = createUniqueId();
  onMount(() => {
    void props.model.refresh();
  });
  const disabled = () => props.disabled || props.model.busy();
  return (
    <div class="output-profiles">
      <div class="output-profile-picker">
        <label>
          {t("Profil d’écoute")}
          <ChoiceSelect
            label={t("Profil d’écoute")}
            value={props.model.selected()}
            disabled={disabled()}
            onChange={(value) => void props.model.apply(value)}
            options={[
              { value: "", label: t("Choisir un profil"), disabled: true },
              ...props.model.entries().map((e) => ({ value: e.id, label: e.name })),
            ]}
          />
        </label>
        <RefreshButton
          label={t("Actualiser les profils")}
          busy={props.model.busy()}
          disabled={props.disabled}
          onRefresh={() => void props.model.refresh()}
        />
      </div>
      <Show when={props.model.selected()}>
        <p class="muted">
          {props.model.name()}
          {props.model.modified() ? ` · ${t("Modifié")}` : ""}
        </p>
      </Show>
      <CheckboxRow
        checked={props.model.remembered()}
        disabled={disabled() || !props.model.selected()}
        onChange={(event) => void props.model.remember(event.currentTarget.checked)}
      >
        {t("Rappeler ce profil pour cette sortie")}
      </CheckboxRow>
      <Feedback error persistent message={props.model.error()} />
      <Show when={!props.compact}>
        <div class="settings-actions">
          <button
            type="button"
            disabled={disabled() || !props.model.modified() || !props.model.writable()}
            onClick={() => void props.model.save(props.model.name(), true)}
          >
            {t("Enregistrer les modifications")}
          </button>
          <button
            type="button"
            disabled={disabled() || !props.model.selected()}
            onClick={() => void props.model.apply(props.model.selected())}
          >
            {t("Revenir au profil enregistré")}
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void props.model.save(name());
          }}
        >
          <label for={id}>{t("Nom du nouveau profil")}</label>
          <input
            id={id}
            name="profile-name"
            value={name()}
            maxlength={120}
            required
            disabled={disabled()}
            onInput={(e) => setName(e.currentTarget.value)}
          />
          <button type="submit" disabled={disabled()}>
            {t("Enregistrer sous…")}
          </button>
        </form>
        <p class="muted">
          {t(
            "Les profils conservent les traitements et le mode de lecture. Le volume d’écoute reste indépendant.",
          )}
        </p>
      </Show>
    </div>
  );
}
