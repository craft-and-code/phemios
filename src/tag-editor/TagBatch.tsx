import { SearchInput } from "../../packages/ui/SearchInput";
import { TagClearField } from "./TagClearField";
import { t } from "../i18n";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { Button } from "../../packages/ui/Button";
import { ChoiceSelect } from "../../packages/ui/ChoiceSelect";
import { Icon } from "../components/Icon";
import type { createTagEditor } from "./controller";
import { cellText, cellValues, columns } from "./model";
/** Only fields explicitly touched in this form are applied to the selected rows. */
export function TagBatch(props: { editor: ReturnType<typeof createTagEditor> }) {
  const e = props.editor,
    [draft, setDraft] = createSignal<Record<string, string>>({}),
    [release, setRelease] = createSignal(""),
    [extra, setExtra] = createSignal(""),
    [extraValue, setExtraValue] = createSignal("");
  const selected = createMemo(() =>
    e.rows().filter((row) => e.selected().includes(row.reference) && !row.readOnly),
  );
  createEffect(() => {
    e.selected();
    setDraft({});
    setExtra("");
    setExtraValue("");
  });
  const common = (key: string) => {
    const values = selected().map((r) => cellText(key, r.draft[key]));
    return values.length && values.every((v) => v === values[0]) ? values[0]! : "";
  };
  const advanced = createMemo(() =>
    selected().reduce<string[]>(
      (keys, row, i) =>
        i === 0
          ? row.snapshot.available
          : keys.filter((key) => row.snapshot.available.includes(key)),
      [],
    ),
  );
  return (
    <section class="tag-batch">
      <h2>
        {t("Modification groupée")} <span>{t("{0} sélectionnée(s)", e.selected().length)}</span>
      </h2>
      <p class="muted">
        {t(
          "Seuls les champs modifiés ici sont appliqués. Plusieurs valeurs : séparez par « ; » suivi d’un espace.",
        )}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const applied = e.edit(
            e.selected().flatMap((reference) =>
              Object.entries(draft()).map(([field, value]) => ({
                reference,
                field,
                values: cellValues(field, value),
              })),
            ),
          );
          if (applied) setDraft({});
        }}
      >
        <fieldset disabled={!e.writable() || !selected().length}>
          <div class="tag-batch-fields">
            <For each={columns.filter(([key]) => key !== "title" && key !== "track")}>
              {([key, label]) => (
                <label>
                  {t(label)}
                  <TagClearField
                    label={t("Sélection · {0}", t(label))}
                    value={draft()[key] ?? common(key)}
                    mixed={
                      !(key in draft()) &&
                      selected().some(
                        (r) =>
                          cellText(key, r.draft[key]) !== cellText(key, selected()[0]?.draft[key]),
                      )
                    }
                    disabled={!e.writable() || !selected().length}
                    onClear={() => setDraft((old) => ({ ...old, [key]: "" }))}
                  >
                    {key === "comment" ? (
                      <textarea
                        rows={2}
                        aria-label={t("Sélection · {0}", t(label))}
                        value={draft()[key] ?? common(key)}
                        placeholder={t("Valeurs différentes ou absentes")}
                        onInput={(event) =>
                          setDraft((old) => ({ ...old, [key]: event.currentTarget.value }))
                        }
                      />
                    ) : (
                      <SearchInput
                        role="textbox"
                        aria-label={t("Sélection · {0}", t(label))}
                        value={draft()[key] ?? common(key)}
                        placeholder={t("Valeurs différentes ou absentes")}
                        onInput={(event) =>
                          setDraft((old) => ({ ...old, [key]: event.currentTarget.value }))
                        }
                      />
                    )}
                  </TagClearField>
                </label>
              )}
            </For>
          </div>
          <Button
            type="submit"
            disabled={!Object.keys(draft()).length}
            icon={<Icon name="check" />}
          >
            {t("Appliquer à la sélection")}
          </Button>
        </fieldset>
      </form>
      <details>
        <summary>{t("MusicBrainz · choisir une édition")}</summary>
        <div class="tag-batch-details">
          <label>
            {t("ID ou URL de l’édition")}
            <TagClearField
              label={t("ID ou URL de l’édition")}
              value={release()}
              disabled={!e.writable()}
              onClear={() => setRelease("")}
            >
              <SearchInput
                role="textbox"
                aria-label={t("ID ou URL de l’édition")}
                value={release()}
                placeholder={t("https://musicbrainz.org/release/…")}
                disabled={!e.writable()}
                onInput={(event) => setRelease(event.currentTarget.value)}
              />
            </TagClearField>
          </label>
          <Button
            busy={e.busy()}
            disabled={!e.writable() || !selected().length || !release().trim()}
            onClick={() => void e.musicbrainz(release()).catch(() => {})}
          >
            {t("Proposer les tags")}
          </Button>
          <p class="muted">
            {t(
              "Association par numéro de piste et disque. Vérifiez l’édition et la numérotation avant validation.",
            )}
          </p>
        </div>
      </details>
      <details>
        <summary>{t("Tags étendus")}</summary>
        <div class="tag-batch-details">
          <Show when={selected().length} fallback={<p>{t("Sélectionnez au moins une piste.")}</p>}>
            <Show when={selected().some((row) => row.snapshot.revision === null)}>
              <Button disabled={!e.writable()} onClick={() => void e.verify().catch(() => {})}>
                {t("Charger les tags des fichiers")}
              </Button>
            </Show>
            <label>
              {t("Champ")}
              <ChoiceSelect
                value={extra()}
                label={t("Tag étendu")}
                options={[
                  { value: "", label: t("Choisir un tag") },
                  ...advanced().map((value) => ({ value, label: value.slice(6) })),
                ]}
                disabled={!e.writable()}
                onChange={(key) => {
                  setExtra(key);
                  setExtraValue(common(key));
                }}
              />
            </label>
            <label>
              {t("Valeur")}
              <TagClearField
                label={t("Valeur du tag étendu")}
                value={extraValue()}
                mixed={
                  !!extra() &&
                  selected().some(
                    (r) =>
                      cellText(extra(), r.draft[extra()]) !==
                      cellText(extra(), selected()[0]?.draft[extra()]),
                  )
                }
                disabled={!e.writable() || !extra()}
                onClear={() => setExtraValue("")}
              >
                <SearchInput
                  role="textbox"
                  aria-label={t("Valeur du tag étendu")}
                  value={extraValue()}
                  disabled={!e.writable() || !extra()}
                  onInput={(event) => setExtraValue(event.currentTarget.value)}
                />
              </TagClearField>
            </label>
            <Button
              disabled={!e.writable() || !extra() || !advanced().includes(extra())}
              onClick={() => e.batch(extra(), cellValues(extra(), extraValue()))}
            >
              {t("Appliquer ce tag")}
            </Button>
          </Show>
        </div>
      </details>
    </section>
  );
}
