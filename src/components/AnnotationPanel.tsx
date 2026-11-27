import { DownloadButton } from "./DownloadButton";
import { downloadNoteAede } from "../platform/desktop";
import { Feedback } from "./Feedback";
import { normalizeName } from "../library/filtering";
import { useAnnotationVocabulary } from "../library/annotation-vocabulary";
import { referenceSource } from "../library/sources";
import { StarRating } from "./StarRating";
import { t } from "../i18n";
import { createEffect, createMemo, createSignal, Show, on, onCleanup } from "solid-js";
import { useLibrary } from "../library/context";
import { createAnnotationRead } from "../library/annotation-read";
import {
  annotationDraftPatch,
  annotationWriter,
  type AnnotationPatch,
} from "../library/annotation-writes";
import { requestAede } from "../platform/desktop";
import { createAnnotationTagWriter } from "../library/annotation-tag-writes";
import { TagInput } from "./TagInput";
import { NoteEditor } from "./NoteEditor";
import { AnnotationText } from "./AnnotationText";
import { Icon } from "./Icon";
/** Validated tags, stars and hearts save independently; rich notes retain their explicit draft. */
export function AnnotationPanel(props: {
  reference: string;
  kind: "artist" | "album" | "track" | "label";
}) {
  const library = useLibrary();
  const vocabulary = useAnnotationVocabulary();
  const [editing, setEditing] = createSignal(false);
  const [editorUnavailable, setEditorUnavailable] = createSignal(true);
  const [rating, setRating] = createSignal<number | null>(null),
    [favourite, setFavourite] = createSignal(false),
    [tags, setTags] = createSignal<string[]>([]),
    [pendingTag, setPendingTag] = createSignal(false),
    [note, setNote] = createSignal(""),
    [pending, setPending] = createSignal(0),
    [savingNotes, setSavingNotes] = createSignal(false),
    [savedNote, setSavedNote] = createSignal(""),
    [savedTags, setSavedTags] = createSignal<string[]>([]),
    [message, setMessage] = createSignal(""),
    [failure, setFailure] = createSignal(""),
    [quickFeedback, setQuickFeedback] = createSignal({ message: "", failed: false });
  let readTags = () => tags(),
    readNote = () => note(),
    disposed = false,
    enteredTags: string[] = [];
  const revisions = { rating: 0, loved: 0 };
  onCleanup(() => {
    disposed = true;
  });
  const read = createAnnotationRead(
    () => props.reference,
    () => library.sessionFor(props.reference),
    (reference) => requestAede("/api/me/v1/annotation", { ref: reference }),
    () => library.annotations[props.reference],
  );
  const scope = read.scope;
  const writer = createMemo(() => {
    const { session, reference } = scope();
    const current = () => !disposed && writer() === controller;
    const controller = annotationWriter({
      reference,
      active: () => !!session && session === library.sessionFor(reference),
      request: (patch) =>
        requestAede(
          "/api/me/v1/annotation",
          { ref: reference },
          "PUT",
          patch,
          referenceSource(reference),
          session,
        ),
      publish: (saved) => library.updateAnnotation(reference, saved),
      pending: (count) => {
        if (current()) setPending(count);
      },
    });
    return controller;
  });
  createEffect(
    on(scope, () => {
      setRating(null);
      setFavourite(false);
      setTags([]);
      setNote("");
      setSavedNote("");
      setSavedTags([]);
      setMessage("");
      setFailure("");
      setQuickFeedback({ message: "", failed: false });
      setPending(0);
      setSavingNotes(false);
      setPendingTag(false);
      setEditing(false);
      setEditorUnavailable(true);
      enteredTags = [];
      readTags = () => tags();
      readNote = () => note();
    }),
  );
  createEffect(
    on(read.current, (saved) => {
      if (saved === undefined || read.loading() || read.error()) return;
      setRating(saved?.rating ?? null);
      setFavourite(saved?.loved ?? false);
      setTags(saved?.tags.slice() ?? []);
      setNote(saved?.note ?? "");
      setSavedNote(note());
      setSavedTags(tags());
      setMessage("");
      setFailure("");
      setPending(0);
      setSavingNotes(false);
      setPendingTag(false);
      setEditing(false);
      library.updateAnnotation(props.reference, saved);
    }),
  );
  createEffect(() => {
    const saved = library.annotations[props.reference];
    if (!pending()) {
      setFavourite(saved?.loved ?? false);
      setRating(saved?.rating ?? null);
      if (!editing() && !savingNotes()) {
        setNote(saved?.note ?? "");
        setSavedNote(saved?.note ?? "");
        setTags(saved?.tags.slice() ?? []);
        setSavedTags(saved?.tags.slice() ?? []);
      }
    }
  });
  const current = (held: ReturnType<typeof annotationWriter>) => !disposed && held === writer();
  async function quickSave(field: "rating" | "loved", value: number | boolean | null) {
    const held = writer(),
      revision = ++revisions[field];
    setQuickFeedback({ message: "", failed: false });
    try {
      const saved = await held.write({ [field]: value } as AnnotationPatch);
      if (saved !== undefined && current(held))
        setQuickFeedback({
          failed: false,
          message: t(
            "Étoiles et favori de {0} enregistrés dans Aède.",
            props.kind === "label"
              ? t("ce label")
              : props.kind === "artist"
                ? t("cet artiste")
                : props.kind === "track"
                  ? t("cette piste")
                  : t("cet album"),
          ),
        });
    } catch (error) {
      if (!current(held)) return;
      if (revision === revisions[field]) {
        const saved = library.annotations[props.reference];
        if (field === "rating") setRating(saved?.rating ?? null);
        else setFavourite(saved?.loved ?? false);
      }
      setQuickFeedback({
        failed: true,
        message: error instanceof Error ? error.message : t("Enregistrement impossible."),
      });
    }
  }
  const saveTags = createAnnotationTagWriter({
    writer,
    current,
    saved: (value) => {
      setTags(value);
      setSavedTags(value);
      setFailure("");
      const session = library.sessionFor(props.reference);
      if (session && enteredTags.length)
        library.tagPreferences.remember(
          session,
          enteredTags.filter((tag) =>
            value.some((saved) => normalizeName(saved) === normalizeName(tag)),
          ),
          referenceSource(props.reference),
        );
      enteredTags = [];
      setMessage(t("Étiquettes enregistrées dans votre compte Aède."));
    },
    failed: setFailure,
  });
  async function saveNotes() {
    if (blocked() || savingNotes() || pending()) return;
    const held = writer();
    const patch = annotationDraftPatch(
      { ...(!editorUnavailable() ? { note: readNote() } : {}), tags: readTags() },
      { note: savedNote(), tags: savedTags() },
    );
    if (!Object.keys(patch).length) {
      setNote(savedNote());
      setPendingTag(false);
      setEditing(false);
      return;
    }
    setSavingNotes(true);
    setMessage("");
    setFailure("");
    try {
      const saved = await held.write(patch);
      if (saved !== undefined && current(held)) {
        const confirmedTags = saved?.tags ?? [];
        setSavedNote(saved?.note ?? "");
        setNote(savedNote());
        setTags(confirmedTags);
        setSavedTags(confirmedTags);
        setPendingTag(false);
        const session = library.sessionFor(props.reference);
        if (session && enteredTags.length)
          library.tagPreferences.remember(
            session,
            enteredTags.filter((tag) =>
              confirmedTags.some((value) => normalizeName(value) === normalizeName(tag)),
            ),
            referenceSource(props.reference),
          );
        enteredTags = [];
        setMessage(t("Notes et étiquettes enregistrées dans votre compte Aède."));
        setEditing(false);
      }
    } catch (error) {
      if (current(held))
        setFailure(error instanceof Error ? error.message : t("Enregistrement impossible."));
    } finally {
      if (current(held)) setSavingNotes(false);
    }
  }
  const blocked = () =>
    !library.sessionFor(props.reference) ||
    library.sessionFor(props.reference)?.account.role === "auditor" ||
    read.loading() ||
    !!read.error();
  const dirty = () =>
    note() !== savedNote() ||
    pendingTag() ||
    JSON.stringify(tags()) !== JSON.stringify(savedTags());
  return (
    <section class="annotation-panel">
      <h2>
        {t("Annotations de")}{" "}
        {props.kind === "label"
          ? t("ce label")
          : props.kind === "artist"
            ? t("l’artiste")
            : props.kind === "track"
              ? t("la piste")
              : t("l’album")}
      </h2>
      <Show when={!library.sessionFor(props.reference)}>
        <p class="notice">{t("Connectez-vous pour enregistrer vos annotations.")}</p>
      </Show>
      <Show when={read.error()}>
        <Feedback error persistent message={String(read.error())} />
        <button onClick={() => read.refetch()}>{t("Réessayer les annotations")}</button>
      </Show>
      <div class="annotation-controls">
        <fieldset aria-label={t("Note personnelle")} disabled={blocked()}>
          <StarRating
            value={rating()}
            label={t("Note personnelle")}
            onChange={(selected) => {
              setRating(selected);
              void quickSave("rating", selected);
            }}
          />
        </fieldset>
        <button
          disabled={blocked()}
          class="annotation-heart"
          aria-label={favourite() ? t("Retirer des favoris") : t("Ajouter aux favoris")}
          title={favourite() ? t("Retirer des favoris") : t("Ajouter aux favoris")}
          aria-pressed={favourite()}
          onClick={() => {
            const selected = !favourite();
            setFavourite(selected);
            void quickSave("loved", selected);
          }}
        >
          <Icon name="heart" />
        </button>
      </div>
      <AnnotationText
        tags={savedTags()}
        note={savedNote()}
        editing={editing()}
        disabled={blocked()}
        onEdit={() => {
          enteredTags = [];
          setEditorUnavailable(true);
          readNote = () => note();
          setEditing(true);
        }}
        actions={
          <Show when={savedNote().trim()}>
            <DownloadButton
              label={t("Télécharger la note personnelle")}
              identity={scope()}
              disabled={!scope().session || read.loading() || !!read.error()}
              onClick={() => downloadNoteAede(props.reference)}
            />
          </Show>
        }
      >
        <TagInput
          autofocus
          onEntered={(value) => {
            enteredTags.push(...value);
          }}
          value={tags()}
          vocabulary={vocabulary(
            referenceSource(props.reference),
            library.sessionFor(props.reference),
          )}
          disabled={blocked() || savingNotes()}
          resetKey={`${library.sessionFor(props.reference)?.account.id ?? ""}:${props.reference}`}
          onChange={(value) => {
            setTags(value);
            setMessage("");
            setFailure("");
            void saveTags(value);
          }}
          onPending={setPendingTag}
          onRead={(read) => {
            readTags = read;
          }}
        />
        <div class="annotation-note">
          <h3 class="annotation-note-heading">{t("Notes personnelles")}</h3>
          <NoteEditor
            value={note()}
            disabled={blocked() || savingNotes()}
            onChange={(value) => {
              setNote(value);
              setMessage("");
            }}
            onUnavailable={setEditorUnavailable}
            onRead={(read) => {
              readNote = read;
            }}
          />
        </div>
        <div class="annotation-edit-actions">
          <button
            class="primary"
            disabled={
              blocked() ||
              savingNotes() ||
              pending() > 0 ||
              (editorUnavailable() &&
                !pendingTag() &&
                JSON.stringify(tags()) === JSON.stringify(savedTags()))
            }
            onClick={saveNotes}
          >
            {t("Enregistrer les notes et étiquettes")}{" "}
          </button>
          <button
            class="quiet"
            disabled={savingNotes()}
            onClick={() => {
              setTags(savedTags().slice());
              setNote(savedNote());
              setPendingTag(false);
              setFailure("");
              setEditing(false);
            }}
          >
            {t("Annuler")}{" "}
          </button>
        </div>
      </AnnotationText>
      <Show when={library.tagPreferences.error()}>
        <Feedback error persistent message={library.tagPreferences.error()} />
      </Show>
      <Show
        when={savingNotes() || dirty()}
        fallback={<Feedback message={message()} onClose={() => setMessage("")} />}
      >
        <p role="status">
          {savingNotes()
            ? t("Enregistrement dans Aède…")
            : t("Notes et étiquettes non enregistrées.")}
        </p>
      </Show>
      <Feedback
        class="annotation-feedback"
        message={quickFeedback().message}
        error={quickFeedback().failed}
        persistent={quickFeedback().failed}
        onClose={() => setQuickFeedback({ message: "", failed: false })}
      />
      <Show when={failure()}>
        <Feedback error persistent message={failure()} />
        <p class="muted">{t("Les notes en cours sont conservées.")}</p>
      </Show>
    </section>
  );
}
