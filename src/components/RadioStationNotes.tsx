import { IconButton } from "../../packages/ui/IconButton";
import { createSignal, createUniqueId, onCleanup, Show } from "solid-js";
import { t } from "../i18n";
import { createDiagnosticRead } from "../library/diagnostic-read";
import type { AccountSession } from "../library/server";
import type { SourceId } from "../library/sources";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import { Icon } from "./Icon";
import { PageLoader } from "./PageLoader";

export interface RadioNoteScope {
  station: string;
  session: AccountSession;
  source: SourceId;
}
export interface RadioNoteEdit {
  expected: string;
  note: string;
}
const limit = 2000;

function confirmedNote(value: unknown) {
  const note = (value as { note?: unknown } | null)?.note;
  if (typeof note !== "string" || [...note].length > limit)
    throw new Error(t("Réponse Aède invalide."));
  return note;
}

/** Each station/account mounts its own editor; only accepted writes replace its confirmed note. */
export function RadioStationNotes(props: {
  scope: RadioNoteScope;
  request: (scope: RadioNoteScope, edit?: RadioNoteEdit) => Promise<unknown>;
}) {
  const title = createUniqueId(),
    field = createUniqueId();
  let active = true,
    editButton: HTMLButtonElement | undefined;
  onCleanup(() => {
    active = false;
  });
  const read = createDiagnosticRead(
    () => props.scope,
    async (scope) => confirmedNote(await props.request(scope)),
    { retainOnError: true },
  );
  const [draft, setDraft] = createSignal(""),
    [editing, setEditing] = createSignal(false),
    [saving, setSaving] = createSignal(false),
    [failure, setFailure] = createSignal("");
  const writable = () => props.scope.session.account.role !== "auditor";
  const canEdit = () =>
    writable() && read.current() !== undefined && !read.loading() && !read.error();
  const submitted = () => (draft().trim() ? draft() : "");
  function finish() {
    setEditing(false);
    setFailure("");
    queueMicrotask(() => {
      if (active) editButton?.focus();
    });
  }
  async function save() {
    const scope = props.scope,
      expected = read.current(),
      note = submitted();
    if (
      !active ||
      !editing() ||
      !canEdit() ||
      saving() ||
      expected === undefined ||
      expected === note
    )
      return;
    const current = () => active && scope === props.scope;
    setSaving(true);
    setFailure("");
    try {
      const saved = confirmedNote(await props.request(scope, { expected, note }));
      if (!current()) return;
      if (saved !== note) throw new Error(t("Réponse Aède invalide."));
      read.acceptWrite(scope, saved);
      finish();
    } catch (error) {
      if (current()) setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      if (current()) setSaving(false);
    }
  }
  return (
    <section class="radio-personal-note" aria-labelledby={title}>
      <header class="radio-editorial-heading">
        <h2 id={title}>{t("Notes personnelles")}</h2>
        <Show when={canEdit() && !editing()}>
          <IconButton
            ref={(element) => {
              editButton = element;
            }}
            type="button"
            class="icon-button quiet"
            label={t("Modifier la note")}
            title={t("Modifier la note")}
            onClick={() => {
              setDraft(read.current() ?? "");
              setEditing(true);
            }}
            icon={<Icon name="edit" />}
          />
        </Show>
      </header>
      <Show when={read.loading() && read.current() === undefined}>
        <PageLoader inline />
      </Show>
      <Feedback error persistent message={read.error() || failure()} />
      <Show when={read.error() || failure()}>
        <ActionButton
          type="button"
          icon="refresh"
          disabled={saving() || read.loading()}
          onClick={() => {
            setFailure("");
            void read.refetch();
          }}
        >
          {t("Actualiser la note")}
        </ActionButton>
      </Show>
      <Show
        when={editing()}
        fallback={
          <Show when={read.current() !== undefined}>
            <p class="radio-personal-note-text" classList={{ muted: !read.current() }}>
              {read.current() || t("Aucune note personnelle.")}
            </p>
          </Show>
        }
      >
        <form
          aria-labelledby={title}
          aria-busy={saving() || undefined}
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label for={field}>{t("Note personnelle")}</label>
          <textarea
            id={field}
            rows="4"
            maxLength={limit}
            value={draft()}
            readOnly={saving()}
            onInput={(event) => setDraft(event.currentTarget.value)}
            ref={(element) => {
              queueMicrotask(() => {
                if (element.isConnected) element.focus();
              });
            }}
          />
          <div class="settings-actions">
            <ActionButton
              type="submit"
              class="primary"
              busy={saving()}
              disabled={!canEdit() || submitted() === read.current()}
            >
              {t("Enregistrer")}
            </ActionButton>
            <ActionButton type="button" disabled={saving()} onClick={finish}>
              {t("Annuler")}
            </ActionButton>
          </div>
        </form>
      </Show>
    </section>
  );
}
