import { IconButton } from "../../packages/ui/IconButton";
import { CollectionTitle } from "./CollectionTitle";
import { Feedback } from "./Feedback";
import { createSignal, Show } from "solid-js";
import type { JSX } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { renameSavedCollection } from "../library/collection-rename";
import { Icon } from "./Icon";
/** Inline focused name editing keeps the existing rule and dates on the authenticated owner. */
export function RenameCollection(props: {
  id?: string | undefined;
  name: string;
  children?: JSX.Element;
  mode?: JSX.Element;
  actions?: JSX.Element;
  onEdit?: (() => void) | undefined;
  onRenamed: (name: string) => void;
}) {
  const library = useLibrary(),
    [editing, setEditing] = createSignal(false),
    [name, setName] = createSignal(props.name),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  let input: HTMLInputElement | undefined;
  const writable = () => !!library.session() && library.session()?.account.role !== "auditor";
  async function save() {
    if (busy() || !writable()) return;
    const session = library.session(),
      source = library.source(),
      held = props.name;
    setBusy(true);
    setError("");
    const current = () =>
      session === library.session() && source === library.source() && held === props.name;
    try {
      if (await renameSavedCollection(held, name(), source, current, props.id, session)) {
        setEditing(false);
        props.onRenamed(name().trim());
      }
    } catch (failure) {
      if (current()) setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div class="collection-name">
      <Show
        when={editing()}
        fallback={<CollectionTitle name={props.name}>{props.mode}</CollectionTitle>}
      >
        <form
          class="collection-name-editor"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <input
            ref={(element) => {
              input = element;
            }}
            required
            maxlength="256"
            aria-label={t("Nom de la collection")}
            value={name()}
            disabled={busy()}
            onInput={(e) => setName(e.currentTarget.value)}
          />
          <button
            type="submit"
            class="icon-button"
            disabled={busy()}
            aria-label={t("Enregistrer le nom")}
            title={t("Enregistrer le nom")}
          >
            <Icon name="check" />
          </button>
          <button
            type="button"
            class="icon-button quiet icon-close"
            disabled={busy()}
            aria-label={t("Annuler")}
            onClick={() => {
              setEditing(false);
              setError("");
            }}
          >
            <Icon name="close" />
          </button>
        </form>
      </Show>
      {props.children}
      <div class="collection-name-actions">
        <Show when={!editing()}>
          {props.actions}
          <IconButton
            icon={<Icon name="edit" />}
            class="icon-button quiet collection-edit"
            label={
              props.onEdit
                ? t("Modifier la collection {0}", props.name)
                : t("Renommer {0}", props.name)
            }
            title={
              props.onEdit
                ? t("Modifier la collection {0}", props.name)
                : t("Renommer la collection")
            }
            disabled={!writable()}
            onClick={() => {
              if (props.onEdit) {
                props.onEdit();
                return;
              }
              setName(props.name);
              setError("");
              setEditing(true);
              queueMicrotask(() => {
                input?.focus();
                input?.select();
              });
            }}
          />
        </Show>
      </div>
      <Show when={error()}>
        <Feedback error message={error()} onClose={() => setError("")} />
      </Show>
    </div>
  );
}
