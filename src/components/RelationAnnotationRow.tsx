import { createSignal, For, onCleanup, Show } from "solid-js";
import { t } from "../i18n";
import { isRelationReference, relationsLink } from "../library/relation-browser";
import type { AnnotatedRelation, RelationText } from "../library/relation-annotations";
import { trackCreditDescription } from "../library/track-detail";
import { AnnotationText } from "./AnnotationText";
import { Feedback } from "./Feedback";
import { ConfirmationDialog } from "./ConfirmationDialog";
import { NoteEditor } from "./NoteEditor";
import { TagInput } from "./TagInput";

/** Render and edit one exact edge independently of other credits on the same pair. */
export function RelationAnnotationRow(props: {
  edge: AnnotatedRelation;
  vocabulary: readonly string[];
  writable?: boolean;
  removable?: boolean;
  save?: (expected: RelationText, value: RelationText) => Promise<RelationText | null>;
}) {
  const [saved, setSaved] = createSignal(props.edge.annotation ?? { note: null, tags: [] });
  const [editing, setEditing] = createSignal(false),
    [busy, setBusy] = createSignal(false);
  const [unavailable, setUnavailable] = createSignal(true),
    [error, setError] = createSignal("");
  const [tags, setTags] = createSignal(saved().tags);
  const [note, setNote] = createSignal(saved().note ?? "");
  const [removing, setRemoving] = createSignal(false);
  let readNote = note,
    readTags = tags,
    alive = true;
  onCleanup(() => {
    alive = false;
  });
  function edit() {
    setUnavailable(true);
    setNote(saved().note ?? "");
    setTags(saved().tags);
    setError("");
    setEditing(true);
  }
  async function save(remove = false) {
    const write = props.save;
    if (!write || busy() || (!remove && unavailable()) || !props.writable) return;
    const text = remove ? "" : readNote();
    setBusy(true);
    setError("");
    try {
      const value = await write(saved(), {
        note: text.trim() ? text : null,
        tags: remove ? [] : readTags(),
      });
      if (!alive) return;
      setSaved(value ?? { note: null, tags: [] });
      setEditing(false);
    } catch (failure) {
      if (alive) setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (alive) setBusy(false);
    }
  }
  const description = () => {
    const [kind, role] = props.edge.kind.split(":", 2);
    if (kind === "credit" && role) return trackCreditDescription({ role });
    if (kind === "membership" && role) return `${t("Membres")} · ${role}`;
    return props.edge.kind.replaceAll("_", " ");
  };
  return (
    <section class="relation-annotation-row">
      <div class="relation-proof">
        <For each={[props.edge.from, props.edge.to]}>
          {(end, index) => (
            <>
              <Show when={index()}>
                <span aria-hidden="true">→</span>
              </Show>
              <Show
                when={props.edge.available !== false && isRelationReference(end.reference)}
                fallback={<span>{end.title || end.reference}</span>}
              >
                <a href={relationsLink(end.reference)}>{end.title || end.reference}</a>
              </Show>
            </>
          )}
        </For>
        <small>
          {[
            description(),
            props.edge.provenance === "musicbrainz" ? "MusicBrainz" : props.edge.provenance,
            [props.edge.began, props.edge.ended].filter(Boolean).join(" – "),
            props.edge.available === false && t("Lien indisponible"),
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </div>
      <AnnotationText
        tags={saved().tags}
        note={saved().note ?? ""}
        editing={editing()}
        disabled={!props.writable}
        onEdit={props.save ? edit : undefined}
      >
        <TagInput
          autofocus
          value={tags()}
          vocabulary={props.vocabulary}
          disabled={busy()}
          resetKey={props.edge.id}
          deferredSave
          onChange={setTags}
          onPending={() => {}}
          onRead={(read) => {
            readTags = read;
          }}
        />
        <div class="annotation-note">
          <NoteEditor
            value={note()}
            disabled={busy()}
            onChange={setNote}
            onRead={(read) => {
              readNote = read;
            }}
            onUnavailable={setUnavailable}
          />
        </div>
        <div class="annotation-edit-actions">
          <button
            type="button"
            class="primary"
            disabled={busy() || unavailable()}
            onClick={() => void save()}
          >
            {t("Enregistrer")}
          </button>
          <button type="button" class="quiet" disabled={busy()} onClick={() => setEditing(false)}>
            {t("Annuler")}
          </button>
        </div>
        <Feedback error persistent message={error()} />
      </AnnotationText>
      <Show when={props.removable && props.writable && !editing()}>
        <button type="button" class="quiet" disabled={busy()} onClick={() => setRemoving(true)}>
          {t("Supprimer l’annotation")}
        </button>
        <Feedback error persistent message={error()} />
      </Show>
      <Show when={removing()}>
        <ConfirmationDialog
          title={t("Supprimer l’annotation")}
          description={t("La note et les étiquettes de ce lien seront supprimées.")}
          confirmLabel={t("Supprimer")}
          onCancel={() => setRemoving(false)}
          onConfirm={() => {
            setRemoving(false);
            void save(true);
          }}
        />
      </Show>
    </section>
  );
}
