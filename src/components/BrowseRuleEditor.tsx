import { For, Index, Show } from "solid-js";
import { ChoiceSelect } from "./ChoiceSelect";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { t } from "../i18n";
/** Edit engine-projected navigation fields while retaining all unmodified filter keys. */
export function BrowseRuleEditor(props: {
  value: Record<string, unknown>;
  views: readonly string[];
  disabled: boolean;
  onChange: (value: Record<string, unknown>) => void;
}) {
  const patch = (key: string, value: unknown) => props.onChange({ ...props.value, [key]: value });
  const interval = (key: string, index: number, value: number) => {
    const before = props.value[key] as number[];
    const next = [...(before ?? [0, key === "years" ? 9999 : 26])];
    next[index] = value;
    patch(key, next);
  };
  return (
    <fieldset disabled={props.disabled} class="browse-rule-editor">
      <legend>{t("Filtres de navigation")}</legend>
      <label>
        {t("Vue")}
        <ChoiceSelect
          label={t("Vue")}
          value={String(props.value.view ?? "")}
          options={props.views.map((value) => ({
            value,
            label: t(
              (
                {
                  artists: "Artistes",
                  tracks: "Pistes",
                  albums: "Albums",
                  boxsets: "Coffrets",
                  compilations: "Compilations",
                  countries: "Pays",
                  genres: "Genres",
                  composers: "Compositeurs",
                  rated: "Notes",
                  favourites: "Favoris",
                  tags: "Étiquettes",
                  label: "Label",
                } as Record<string, string>
              )[value] ?? value,
            ),
          }))}
          disabled={props.disabled}
          onChange={(value) => patch("view", value)}
        />
      </label>
      <label>
        {t("Réglettes visibles")}
        <ChoiceSelect
          label={t("Réglettes visibles")}
          value={String(props.value.mode ?? "none")}
          options={[
            { value: "none", label: t("Aucune") },
            { value: "years", label: t("Années") },
            { value: "alphabet", label: t("Alphabet") },
            { value: "both", label: t("Années et alphabet") },
          ]}
          disabled={props.disabled}
          onChange={(value) => patch("mode", value)}
        />
      </label>
      <For each={["years", "alphabet"]}>
        {(key) => (
          <div class="rule-range">
            <span>{key === "years" ? t("Années") : t("Alphabet")}</span>
            <For each={[0, 1]}>
              {(edge) => (
                <label>
                  {edge ? t("Maximum") : t("Minimum")}
                  <Show
                    when={key === "years"}
                    fallback={
                      <ChoiceSelect
                        label={edge ? t("Lettre maximale") : t("Lettre minimale")}
                        value={Number(
                          (props.value[key] as number[] | undefined)?.[edge] ?? (edge ? 26 : 0),
                        )}
                        options={[..."#ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((label, value) => ({
                          value: String(value),
                          label,
                        }))}
                        disabled={props.disabled}
                        onChange={(value) => interval(key, edge, Number(value))}
                      />
                    }
                  >
                    <input
                      type="number"
                      min="0"
                      max="9999"
                      value={Number(
                        (props.value[key] as number[] | undefined)?.[edge] ?? (edge ? 9999 : 0),
                      )}
                      onInput={(event) => interval(key, edge, event.currentTarget.valueAsNumber)}
                    />
                  </Show>
                </label>
              )}
            </For>
          </div>
        )}
      </For>
      <CheckboxRow
        checked={props.value.includeUnknownYear === true}
        onChange={(e) => patch("includeUnknownYear", e.currentTarget.checked)}
      >
        {t("Inclure les années inconnues")}
      </CheckboxRow>
      <label>
        {t("Recherche")}
        <input
          value={String(props.value.query ?? "")}
          onInput={(e) => patch("query", e.currentTarget.value)}
        />
      </label>
      <Show when={props.value.reverse !== undefined}>
        <CheckboxRow
          checked={props.value.reverse === true}
          onChange={(e) => patch("reverse", e.currentTarget.checked)}
        >
          {t("Ordre inversé")}
        </CheckboxRow>
      </Show>
      <Show when={props.value.genre !== undefined}>
        <label>
          {t("Genre")}
          <input
            value={String(props.value.genre)}
            onInput={(e) => patch("genre", e.currentTarget.value)}
          />
        </label>
      </Show>
      <Show when={props.value.ratings !== undefined}>
        <div class="rule-range">
          <span>{t("Notes")}</span>
          <For each={[0, 1]}>
            {(edge) => (
              <input
                aria-label={edge ? t("Note maximale") : t("Note minimale")}
                type="number"
                min="1"
                max="5"
                value={(props.value.ratings as number[])[edge]}
                onInput={(e) => interval("ratings", edge, e.currentTarget.valueAsNumber)}
              />
            )}
          </For>
        </div>
      </Show>
      <Show when={props.value.label !== undefined}>
        <label>
          {t("Label")}
          <input
            value={String(props.value.label)}
            onInput={(e) => patch("label", e.currentTarget.value)}
          />
        </label>
      </Show>
      <For each={["countries", "genres", "tags", "composers"]}>
        {(key) => (
          <Show when={Array.isArray(props.value[key])}>
            <fieldset>
              <legend>
                {t(
                  (
                    {
                      countries: "Pays",
                      genres: "Genres",
                      tags: "Étiquettes",
                      composers: "Compositeurs",
                    } as Record<string, string>
                  )[key] ?? key,
                )}
              </legend>
              <Index each={props.value[key] as (string | null)[]}>
                {(value, index) => (
                  <div class="rule-list-entry">
                    <input
                      aria-label={t("Valeur {0}", index + 1)}
                      value={value() ?? ""}
                      placeholder={value() === null ? t("Inconnu") : ""}
                      onInput={(e) => {
                        const next = [...(props.value[key] as (string | null)[])];
                        next[index] = e.currentTarget.value;
                        patch(key, next);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        patch(
                          key,
                          (props.value[key] as unknown[]).filter((_, at) => at !== index),
                        )
                      }
                    >
                      {t("Retirer")}
                    </button>
                  </div>
                )}
              </Index>
              <button
                type="button"
                onClick={() => patch(key, [...(props.value[key] as unknown[]), ""])}
              >
                {t("Ajouter")}
              </button>
              <Show when={key === "countries"}>
                <button
                  type="button"
                  onClick={() => patch(key, [...(props.value[key] as unknown[]), null])}
                >
                  {t("Ajouter une valeur inconnue")}
                </button>
              </Show>
            </fieldset>
          </Show>
        )}
      </For>
    </fieldset>
  );
}
