import { Index, Match, Switch, Show } from "solid-js";
import { ChoiceSelect } from "./ChoiceSelect";
import { BrowseRuleEditor } from "./BrowseRuleEditor";
import { Icon } from "./Icon";
import type { RuleNode, RuleProjection } from "../library/query-editor";
import { t } from "../i18n";
const operators: Record<string, string> = {
  contains: "Contient",
  is: "Est exactement",
  mbid: "Identifiant MusicBrainz exact",
  eq: "Égal à",
  gt: "Supérieur à",
  gte: "Supérieur ou égal à",
  lt: "Inférieur à",
  lte: "Inférieur ou égal à",
  between: "Entre",
  set: "Présent / oui",
  unset: "Non",
};
const fields: Record<string, string> = {
  "*": "Texte libre",
  title: "Titre",
  artist: "Artiste",
  album: "Album",
  albumartist: "Artiste de l’album",
  genre: "Genre",
  label: "Label",
  path: "Chemin",
  year: "Année",
  duration: "Durée (secondes)",
  size: "Taille (octets)",
  rating: "Note de la piste",
  "album.rating": "Note de l’album",
  "artist.rating": "Note de l’artiste",
  loved: "Favori",
  samplerate: "Fréquence d’échantillonnage",
  bitdepth: "Profondeur",
  channels: "Canaux",
  played: "Nombre d’écoutes",
  container: "Conteneur",
  codec: "Codec",
  lossless: "Sans perte",
  compilation: "Compilation",
  tag: "Tag",
  note: "Note personnelle",
  recording: "Enregistrement",
  work: "Œuvre",
  movement: "Mouvement",
  releasegroup: "Groupe de parutions",
  comment: "Commentaire du fichier",
  lyrics: "Paroles",
  bitrate: "Débit (kb/s)",
  ref: "Référence stable",
  member: "Élément de la bibliothèque",
  "track.loved": "Favori de piste",
  "album.loved": "Favori d’album",
  "artist.loved": "Favori d’artiste",
  "album.tag": "Étiquette d’album",
  "artist.tag": "Étiquette d’artiste",
  "album.note": "Note personnelle d’album",
  "artist.note": "Note personnelle d’artiste",
  composer: "Compositeur",
  lyricist: "Parolier",
  producer: "Producteur",
  engineer: "Ingénieur",
  performer: "Interprète",
  conductor: "Chef d’orchestre",
  orchestra: "Orchestre",
  choir: "Chœur",
  ensemble: "Ensemble",
  soloist: "Soliste",
  remixer: "Remixeur",
  featured: "Artiste invité",
  mainartist: "Artiste principal",
  performing: "Participation musicale",
  instrument: "Instrument",
  guest: "Invité",
  compilationartist: "Artiste de compilation",
  contributor: "Contributeur",
  collaborator: "Collaborateur",
};
/** A generic visual tree edits only the engine's document; parsing and composition stay in Aède. */
export function VisualRuleEditor(props: {
  value: RuleNode;
  schema: RuleProjection;
  disabled: boolean;
  onChange: (value: RuleNode) => void;
  onRemove?: () => void;
  removeDisabled?: boolean;
}) {
  const add = (): Extract<RuleNode, { kind: "term" }> => ({
    kind: "term",
    field: "title",
    operator: "contains",
    value: "",
  });
  const child = (value: () => RuleNode, onChange: (next: RuleNode) => void) => (
    <VisualRuleEditor
      value={value()}
      schema={props.schema}
      disabled={props.disabled}
      onChange={onChange}
    />
  );
  return (
    <fieldset class="visual-rule" disabled={props.disabled}>
      <Show when={props.value.kind === "not"}>
        <legend>{t("Exclure les résultats correspondants")}</legend>
      </Show>
      <Show when={props.onRemove}>
        <button
          type="button"
          class="icon-button quiet rule-remove"
          aria-label={t("Retirer la condition")}
          title={t("Retirer la condition")}
          disabled={props.removeDisabled}
          onClick={() => props.onRemove?.()}
        >
          <Icon name="close" />
        </button>
      </Show>
      <Switch>
        <Match when={props.value.kind === "term" || props.value.kind === "all"}>
          {(() => {
            // Keep match-all intact until the user edits the first condition.
            const term = () => (props.value.kind === "term" ? props.value : add());
            const allowed = () =>
              props.schema.fields.find((f) => f.name === term().field)?.operators ?? [];
            return (
              <>
                <label>
                  {t("Champ")}
                  <ChoiceSelect
                    disabled={props.disabled}
                    label={t("Champ")}
                    filter={{ label: t("Chercher un champ"), empty: t("Aucun champ trouvé") }}
                    value={term().field}
                    options={props.schema.fields.map((f) => ({
                      value: f.name,
                      label: t(fields[f.name] ?? f.name),
                    }))}
                    onChange={(field) => {
                      if (field === term().field) return;
                      const operator =
                        props.schema.fields.find((f) => f.name === field)?.operators[0] ??
                        "contains";
                      props.onChange({
                        kind: "term",
                        field,
                        operator,
                        ...(["set", "unset"].includes(operator) ? {} : { value: "" }),
                      });
                    }}
                  />
                </label>
                <label>
                  {t("Comparaison")}
                  <ChoiceSelect
                    disabled={props.disabled}
                    label={t("Comparaison")}
                    value={term().operator}
                    options={allowed().map((value) => ({
                      value,
                      label: t(operators[value] ?? value),
                    }))}
                    onChange={(operator) => {
                      const current = term();
                      if (operator === current.operator) return;
                      props.onChange({
                        kind: "term",
                        field: current.field,
                        operator,
                        ...(operator === "between"
                          ? { low: "", high: "" }
                          : ["set", "unset"].includes(operator)
                            ? {}
                            : { value: current.value ?? "" }),
                      });
                    }}
                  />
                </label>
                <Show
                  when={term().operator === "between"}
                  fallback={
                    <Show when={!["set", "unset"].includes(term().operator)}>
                      <label>
                        {t("Valeur")}
                        <input
                          value={term().value ?? ""}
                          onInput={(e) =>
                            props.onChange({ ...term(), value: e.currentTarget.value })
                          }
                        />
                      </label>
                    </Show>
                  }
                >
                  <div class="rule-range">
                    <label>
                      {t("Minimum")}
                      <input
                        value={term().low ?? ""}
                        onInput={(e) => props.onChange({ ...term(), low: e.currentTarget.value })}
                      />
                    </label>
                    <label>
                      {t("Maximum")}
                      <input
                        value={term().high ?? ""}
                        onInput={(e) => props.onChange({ ...term(), high: e.currentTarget.value })}
                      />
                    </label>
                  </div>
                </Show>
              </>
            );
          })()}
        </Match>
        <Match when={props.value.kind === "and" || props.value.kind === "or"}>
          {(() => {
            const group = () => props.value as Extract<RuleNode, { kind: "and" | "or" }>;
            return (
              <>
                <label>
                  {t("Combiner les conditions")}
                  <ChoiceSelect
                    disabled={props.disabled}
                    label={t("Combiner les conditions")}
                    value={group().kind}
                    options={[
                      { value: "and", label: t("Toutes les conditions (ET)") },
                      { value: "or", label: t("Au moins une condition (OU)") },
                    ]}
                    onChange={(kind) => props.onChange({ ...group(), kind: kind as "and" | "or" })}
                  />
                </label>
                <Index each={group().children}>
                  {(node, index) => (
                    <VisualRuleEditor
                      value={node()}
                      schema={props.schema}
                      disabled={props.disabled}
                      removeDisabled={group().children.length < 2}
                      onChange={(next) => {
                        const children = [...group().children];
                        children[index] = next;
                        props.onChange({ ...group(), children });
                      }}
                      onRemove={() =>
                        props.onChange({
                          ...group(),
                          children: group().children.filter((_, at) => at !== index),
                        })
                      }
                    />
                  )}
                </Index>
                <button
                  type="button"
                  onClick={() =>
                    props.onChange({ ...group(), children: [...group().children, add()] })
                  }
                >
                  {t("Ajouter une condition")}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    props.onChange({
                      ...group(),
                      children: [...group().children, { kind: "or", children: [add()] }],
                    })
                  }
                >
                  {t("Ajouter un groupe")}
                </button>
              </>
            );
          })()}
        </Match>
        <Match when={props.value.kind === "not"}>
          {(() => {
            const inverse = () => props.value as Extract<RuleNode, { kind: "not" }>;
            return (
              <>
                {child(
                  () => inverse().child,
                  (next) => props.onChange({ kind: "not", child: next }),
                )}
                <button type="button" onClick={() => props.onChange(inverse().child)}>
                  {t("Retirer l’exclusion")}
                </button>
              </>
            );
          })()}
        </Match>
        <Match when={props.value.kind === "browse"}>
          {(() => {
            const browse = () => props.value as Extract<RuleNode, { kind: "browse" }>;
            const setCriteria = (criteria: RuleNode | null) =>
              props.onChange({ ...browse(), criteria });
            return (
              <>
                <BrowseRuleEditor
                  disabled={props.disabled}
                  views={props.schema.browse_views}
                  value={browse().filters}
                  onChange={(filters) => props.onChange({ ...browse(), filters })}
                />
                <Show
                  when={browse().criteria !== undefined}
                  fallback={
                    <p class="notice">{t("Mettez à jour Aède pour ajouter des conditions.")}</p>
                  }
                >
                  <Show
                    when={browse().criteria}
                    fallback={
                      <div class="rule-node-actions">
                        <button type="button" onClick={() => setCriteria(add())}>
                          {t("Ajouter une condition")}
                        </button>
                      </div>
                    }
                  >
                    {(condition) => (
                      <fieldset class="visual-rule">
                        <legend>{t("Conditions supplémentaires")}</legend>
                        {child(condition, setCriteria)}
                        <div class="rule-node-actions">
                          <button type="button" onClick={() => setCriteria(null)}>
                            {t("Retirer les conditions ajoutées")}
                          </button>
                        </div>
                      </fieldset>
                    )}
                  </Show>
                </Show>
              </>
            );
          })()}
        </Match>
      </Switch>
      <Show when={props.value.kind === "term" || props.value.kind === "not"}>
        <div class="rule-node-actions">
          <button
            type="button"
            onClick={() => props.onChange({ kind: "and", children: [props.value, add()] })}
          >
            {t("Ajouter une condition")}
          </button>
          <Show when={props.value.kind === "term"}>
            <button
              type="button"
              onClick={() => props.onChange({ kind: "not", child: props.value })}
            >
              {t("Exclure")}
            </button>
          </Show>
        </div>
      </Show>
    </fieldset>
  );
}
