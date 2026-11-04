import { createEffect, createSignal, Show } from "solid-js";
import { ObjectList } from "./ObjectList";
import { Button } from "../../packages/ui/Button";
import { Icon } from "./Icon";
import { EmptyState } from "./EmptyState";
import { compareTags } from "../library/tags";
import { reorderObjects, objectListAfterRemoval } from "../library/object-list";
import { t } from "../i18n";
/** Vocabulary ordering reuses the shared pointer/touch/native/keyboard list; no annotations are changed. */
export function TagVocabularyView(props: {
  tags: readonly string[];
  identity: unknown;
  disabled?: boolean;
  onOrder: (tags: readonly string[]) => void;
  onExclude: (tag: string) => void;
}) {
  const [selected, setSelected] = createSignal<string>();
  createEffect(() => {
    void props.identity;
    setSelected(undefined);
  });
  function remove() {
    const tag = selected();
    if (!tag || props.disabled || !props.tags.includes(tag)) return;
    const next = objectListAfterRemoval(props.tags, tag);
    props.onExclude(tag);
    setSelected(next);
  }
  return (
    <div class="settings-tag-vocabulary">
      <div class="tag-vocabulary-actions">
        <Button
          disabled={props.disabled || props.tags.length < 2}
          icon={<Icon name="alphabet" />}
          onClick={() => props.onOrder([...props.tags].sort(compareTags))}
        >
          {t("Trier les étiquettes de A à Z")}
        </Button>
        <Button
          disabled={props.disabled || !selected() || !props.tags.includes(selected()!)}
          icon={<Icon name="trash" />}
          onClick={remove}
        >
          {t("Supprimer l’étiquette sélectionnée du vocabulaire")}
        </Button>
      </div>
      <p class="muted">
        {t(
          "Glissez les étiquettes pour choisir leur ordre. Au clavier : Alt + flèche haut ou bas. Les dix premières sont proposées lors de la saisie.",
        )}
      </p>
      <Show
        when={props.tags.length}
        fallback={<EmptyState icon="tags">{t("Aucune étiquette enregistrée.")}</EmptyState>}
      >
        <ObjectList
          label={t("Ordre des étiquettes proposées")}
          items={props.tags}
          selected={selected()}
          onSelect={setSelected}
          empty={t("Aucune étiquette enregistrée.")}
          identity={props.identity}
          disabled={props.disabled}
          onDelete={remove}
          onReorder={(id, before) => props.onOrder(reorderObjects(props.tags, id, before))}
        />
      </Show>
    </div>
  );
}
