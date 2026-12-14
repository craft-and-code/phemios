import { createMemo, createUniqueId, For, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { validCollectionName } from "../navigation/collection-menu";
import { ActionButton } from "./ActionButton";
import { ChoiceSelect } from "./ChoiceSelect";
import { CollectionFreezeToggle } from "./CollectionFreezeToggle";
import { Feedback } from "./Feedback";
import { Icon } from "./Icon";
import "./CollectionWorkshop.css";

type CreationMode = "workshop" | "classic";

/** Both creation modes share one header and retain their drafts on a mode change. */
export function CollectionCreationView(props: {
  mode: CreationMode;
  onMode: (mode: CreationMode) => void;
  busy?: boolean;
  workshop: JSX.Element;
  classic: JSX.Element;
}) {
  const openedWorkshop = createMemo((opened) => opened || props.mode === "workshop", false);
  const modeGroup = createUniqueId();
  return (
    <section class="page collection-creation" aria-labelledby="collection-creation-title">
      <header class="workshop-title">
        <div class="workshop-nav">
          <a class="phemios-button" href="#/collections">
            <Icon name="back" /> {t("Retour aux collections")}
          </a>
          <div class="workshop-mode" role="radiogroup" aria-label={t("Mode de création")}>
            <For each={["workshop", "classic"] as const}>
              {(mode) => (
                <label>
                  <input
                    class="sr-only"
                    type="radio"
                    name={modeGroup}
                    value={mode}
                    checked={props.mode === mode}
                    disabled={props.busy}
                    onChange={() => props.onMode(mode)}
                  />
                  <span>{mode === "workshop" ? t("Atelier") : t("Classique")}</span>
                </label>
              )}
            </For>
          </div>
        </div>
        <h1 id="collection-creation-title">{t("Créer une collection")}</h1>
      </header>
      <Show when={openedWorkshop()}>
        <div hidden={props.mode !== "workshop"}>{props.workshop}</div>
      </Show>
      <div hidden={props.mode !== "classic"}>{props.classic}</div>
    </section>
  );
}

/** The classic form accepts an explicit engine rule or an empty manual collection. */
export function ClassicCollectionForm(props: {
  name: string;
  kind: "smart" | "manual";
  expression: string;
  freeze: boolean;
  busy: boolean;
  error: string;
  onName: (name: string) => void;
  onKind: (kind: "smart" | "manual") => void;
  onExpression: (value: string) => void;
  onFreeze: (freeze: boolean) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const nameHint = createUniqueId();
  const oversizedName = () => !!props.name.trim() && !validCollectionName(props.name.trim());
  const valid = () =>
    validCollectionName(props.name.trim()) &&
    (props.kind === "manual" || !!props.expression.trim());
  return (
    <form
      class="collection-form workshop-classic"
      method="post"
      aria-label={t("Création classique")}
      onSubmit={(event) => {
        event.preventDefault();
        if (valid() && !props.busy) props.onSave();
      }}
    >
      <label>
        {t("Nom de la collection")}
        <input
          required
          maxLength={256}
          disabled={props.busy}
          aria-invalid={oversizedName() || undefined}
          aria-describedby={oversizedName() ? nameHint : undefined}
          value={props.name}
          onInput={(event) => props.onName(event.currentTarget.value)}
        />
      </label>
      <Show when={oversizedName()}>
        <small id={nameHint}>{t("Le nom de la collection doit contenir de 1 à 256 octets.")}</small>
      </Show>
      <div class="workshop-classic-kind">
        <span>{t("Mode de la collection")}</span>
        <ChoiceSelect
          label={t("Mode de la collection")}
          value={props.kind}
          disabled={props.busy}
          options={[
            { value: "smart", label: t("Intelligente — suit une règle") },
            { value: "manual", label: t("Manuelle — contenu choisi") },
          ]}
          onChange={(kind) => props.onKind(kind === "manual" ? "manual" : "smart")}
        />
      </div>
      <Show
        when={props.kind === "smart"}
        fallback={<p>{t("Créez une collection vide, puis ajoutez ses albums ou ses pistes.")}</p>}
      >
        <label>
          {t("Règle Aède")}
          <input
            required
            disabled={props.busy}
            value={props.expression}
            placeholder="genre:Jazz"
            onInput={(event) => props.onExpression(event.currentTarget.value)}
          />
        </label>
        <small>{t("La règle est validée et enregistrée par le moteur Aède.")}</small>
        <CollectionFreezeToggle
          checked={props.freeze}
          disabled={props.busy}
          onChange={props.onFreeze}
        />
      </Show>
      <div class="annotation-edit-actions">
        <ActionButton type="submit" class="primary" busy={props.busy} disabled={!valid()}>
          {t("Enregistrer la collection")}
        </ActionButton>
        <button type="button" class="quiet" disabled={props.busy} onClick={props.onCancel}>
          {t("Annuler")}
        </button>
      </div>
      <Feedback persistent inline error message={props.error} />
    </form>
  );
}
