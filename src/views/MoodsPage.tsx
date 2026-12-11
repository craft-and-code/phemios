import { IconButton } from "../../packages/ui/IconButton";
import { afterAedeReadContention } from "../library/aede-read-contention";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { createPersonalActions } from "../library/personal-actions";
import {
  createMoodPlaybackAdmission,
  MOOD_PAGE_SIZE,
  moodRecoveryOffset,
  readMoodPlayback,
  readMoodReply,
} from "../library/mood-reading";
import { createKeyedRows } from "../library/keyed-rows";
import { moodSearch } from "../library/personal-search";
import { QueueAppend } from "../components/QueueAppend";
import { retainedMoodDirectory, type MoodReply } from "../library/retained-mood-page";
import { MoodFeatures } from "../components/MoodFeatures";
import { moodRefreshForJob } from "../library/mood-features";
import { Feedback } from "../components/Feedback";
import { hasWebServices } from "../platform/desktop";
import { ResultCount } from "../components/ResultCount";
import { StickyHeader } from "../components/StickyHeader";
import { AccountNotice } from "../components/AccountNotice";
import { PageLoader } from "../components/PageLoader";
import { batch, createMemo, on, createEffect, createSignal, onCleanup, For, Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { requestAede } from "../platform/desktop";
import {
  moodName,
  moodReason,
  moodRuleUpdate,
  type MoodDraft,
  type MoodRule,
} from "../library/moods";
import { Icon } from "../components/Icon";
import { CatalogueArtwork } from "../components/CatalogueArtwork";
import { EmptyState } from "../components/EmptyState";
/** Personal editable recipes expose every matching criterion and play only matched tracks. */
export function MoodsPage(props: { query: string }) {
  const library = useLibrary(),
    [selected, setSelected] = createSignal(""),
    [offset, setOffset] = createSignal(0),
    [editing, setEditing] = createSignal<{ id: string; initial: MoodDraft }>(),
    [name, setName] = createSignal(""),
    [tags, setTags] = createSignal(""),
    [genres, setGenres] = createSignal(""),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [submitting, setSubmitting] = createSignal(false),
    [restoringTracking, setRestoringTracking] = createSignal(false),
    [expected, setExpected] = createSignal("");
  const owner = createMemo(() => ({
    session: library.session(),
    source: library.source(),
    visibility: library.parental.viewScope(),
  }));
  const capturePlayback = createMoodPlaybackAdmission(owner, selected);
  const readKey = createMemo(() => ({
    session: owner().session,
    source: owner().source,
    owner: owner(),
    selected: selected(),
    offset: offset(),
    expected: expected(),
  }));
  const response = createDiagnosticRead(
    () => (readKey().session ? readKey() : false),
    async (key, { current }): Promise<MoodReply> => {
      const result = await afterAedeReadContention(
        () => readMoodReply({ ...key, session: key.session! }, current),
        current,
      );
      if (!result) throw new Error(t("Chargement annulé."));
      return { ...key, ...result };
    },
    { retainOnError: true },
  );
  const { current: currentReply, refetch } = response;
  const current = () => currentReply()?.page;
  const lastDirectory = createMemo<MoodReply | undefined>((last) =>
    retainedMoodDirectory(last, currentReply(), readKey()),
  );
  const directory = () => lastDirectory()?.page?.moods;
  function reloadFirstPage(refresh = refetch) {
    if (!offset() && !expected()) return refresh();
    batch(() => {
      setOffset(0);
      setExpected("");
    });
  }
  const actions = createPersonalActions(
    () => "moods",
    library.session,
    library.source,
    () => {
      setSelected("");
      setOffset(0);
      setExpected("");
      setEditing(undefined);
      setName("");
      setTags("");
      setGenres("");
      setError("");
      setBusy(false);
      setSubmitting(false);
      setRestoringTracking(false);
    },
  );
  const rule = () => directory()?.find((mood) => mood.rule.id === selected())?.rule;
  const matched = createMemo(() =>
    (directory() ?? []).filter((mood) =>
      moodSearch({ ...mood.rule, name: moodName(mood.rule) }, props.query),
    ),
  );
  createEffect(
    on(
      () => props.query,
      () => {
        setSelected("");
        setOffset(0);
        setExpected("");
      },
      { defer: true },
    ),
  );
  const cards = createKeyedRows(matched, (mood) => mood.rule.id);
  const featureJob = () =>
    library.tasks
      .jobs()
      .filter((job) => job.source === library.source() && job.kind === "mood_features")
      .at(-1);
  createEffect(
    on([owner, featureJob], ([currentOwner, job], previous) => {
      if (previous?.[0] !== currentOwner) return;
      const refresh = moodRefreshForJob(previous[1], job, offset());
      if (refresh === "first-page") void reloadFirstPage(response.refetchAfterWrite);
      else if (refresh === "current-page") void response.refetchAfterWrite();
    }),
  );
  createEffect(() => {
    if (response.loading() || response.error() || !current()?.acoustic?.warming) return;
    const timer = setTimeout(() => void refetch(), 1000);
    onCleanup(() => clearTimeout(timer));
  });
  async function extract() {
    const current = actions.capture(),
      source = library.source();
    if (!current() || library.session()?.account.role !== "admin" || submitting()) return;
    setSubmitting(true);
    setError("");
    try {
      await library.tasks.features(source);
    } catch (failure) {
      if (current()) setError(String(failure));
    } finally {
      if (current()) setSubmitting(false);
    }
  }
  async function stopFeatures() {
    const current = actions.capture(),
      job = featureJob();
    if (!current() || !job) return;
    try {
      await library.tasks.cancel(job.task_id, job.source);
    } catch (failure) {
      if (current()) setError(String(failure));
    }
  }
  function pageOffset(next: number) {
    batch(() => {
      setExpected(current()?.selection_revision ?? "");
      setOffset(next);
    });
  }
  createEffect(() => {
    const page = current();
    if (!page) return;
    const recovered = moodRecoveryOffset(page);
    if (recovered !== undefined) pageOffset(recovered);
  });
  async function retryFeatureTracking() {
    const current = actions.capture();
    if (!current() || !featureJob()?.tracking_error || restoringTracking()) return;
    const source = library.source();
    setRestoringTracking(true);
    try {
      await library.tasks.restore(source);
    } finally {
      if (current()) setRestoringTracking(false);
    }
  }
  function edit(rule?: MoodRule) {
    const initial = {
      name: rule ? moodName(rule) : "",
      tags: rule?.tags.join(", ") ?? "",
      genres: rule?.genres.join(", ") ?? "",
    };
    setName(initial.name);
    setTags(initial.tags);
    setGenres(initial.genres);
    setEditing({ id: rule?.id ?? `custom:${crypto.randomUUID()}`, initial });
  }
  async function save() {
    const admitted = actions.capture(),
      session = library.session(),
      source = library.source(),
      editor = editing();
    if (!admitted() || !session || !editor || session.account.role === "auditor" || busy()) return;
    const update = moodRuleUpdate(
      editor.id,
      { name: name(), tags: tags(), genres: genres() },
      editor.initial,
    );
    setError("");
    if (!update) {
      setEditing(undefined);
      return;
    }
    setBusy(true);
    try {
      await requestAede("/api/me/v1/moods", {}, "PUT", update, source, session);
      if (!admitted()) return;
      const stillEditing = editing() === editor;
      if (stillEditing) setEditing(undefined);
      if (!stillEditing || selected() === editor.id)
        void reloadFirstPage(response.refetchAfterWrite);
      else
        batch(() => {
          setSelected(editor.id);
          setOffset(0);
          setExpected("");
        });
    } catch (failure) {
      if (admitted()) setError(String(failure));
    } finally {
      if (admitted()) setBusy(false);
    }
  }
  async function play() {
    const admitted = actions.capture(),
      stillInMood = capturePlayback();
    if (
      !admitted() ||
      library.session()?.account.role === "auditor" ||
      busy() ||
      library.player.busy()
    )
      return;
    setBusy(true);
    setError("");
    try {
      const source = library.source(),
        session = library.session(),
        mood = selected(),
        selection = current(),
        audio = !!currentReply()?.audio;
      if (!session || !selection?.total) return;
      if (selection.total > 4096) throw new Error(t("Sélection limitée à 4096 pistes."));
      await library.player.readSelection(async (playerCurrent) => {
        const stillSelected = () => admitted() && stillInMood() && playerCurrent();
        try {
          return await readMoodPlayback(
            { source, session, selected: mood, selection, audio },
            stillSelected,
          );
        } catch (failure) {
          if (!stillSelected()) return;
          void reloadFirstPage();
          throw failure;
        }
      }, source);
    } catch (failure) {
      if (admitted() && stillInMood()) setError(String(failure));
    } finally {
      if (admitted()) setBusy(false);
    }
  }
  return (
    <section class="page result-page moods-page">
      <StickyHeader visible={!!library.session()}>
        <div class="page-heading">
          <ResultCount
            value={selected() ? current()?.total : directory() ? matched().length : undefined}
          />
          <button
            class="icon-button"
            aria-label={t("Créer une ambiance")}
            title={t("Créer une ambiance")}
            disabled={!library.session() || library.session()?.account.role === "auditor"}
            onClick={() => edit()}
          >
            <Icon name="plus" />
          </button>
        </div>
        <Show when={library.origins().length > 1}>
          <div class="choices">
            <For each={library.origins()}>
              {(source) => (
                <button
                  aria-pressed={source === library.source()}
                  onClick={() => library.chooseSource(source)}
                >
                  {source === "local" ? t("Local") : t("Serveur")}
                </button>
              )}
            </For>
          </div>
        </Show>
      </StickyHeader>
      <AccountNotice />
      <Show when={current()?.acoustic}>
        <MoodFeatures
          identity={library.session()}
          coverage={current()?.acoustic}
          {...(featureJob() ? { job: featureJob()! } : {})}
          admin={
            hasWebServices() &&
            !!currentReply()?.extractable &&
            library.session()?.account.role === "admin"
          }
          submitting={submitting()}
          retrying={restoringTracking()}
          onRetry={() => void retryFeatureTracking()}
          onStart={extract}
          onStop={() => void stopFeatures()}
        />
      </Show>
      <Show when={featureJob()?.status === "failed"}>
        <Feedback
          error
          message={
            featureJob()?.result?.stderr ||
            featureJob()?.error?.message ||
            t("Extraction audio interrompue.")
          }
        />
      </Show>
      <div class="mood-cards">
        <For each={cards.keys()}>
          {(id) => {
            const mood = cards.row(id);
            return (
              <button
                type="button"
                class="mood-card"
                aria-pressed={id === selected()}
                onClick={() =>
                  batch(() => {
                    setSelected(id);
                    setOffset(0);
                    setExpected("");
                  })
                }
              >
                <strong>{moodName(mood().rule)}</strong>
                <small>{t("{0} pistes", mood().count)}</small>
              </button>
            );
          }}
        </For>
      </div>
      <Show when={response.loading() && (!directory() || (!!selected() && !current()))}>
        <PageLoader />
      </Show>
      <Feedback error persistent message={response.error() || error()} />
      <Show when={!!response.error()}>
        <button type="button" disabled={response.loading()} onClick={() => void reloadFirstPage()}>
          {t("Réessayer")}
        </button>
      </Show>
      <Show when={editing()}>
        <form
          class="settings-card mood-editor"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <h2>{t("Critères de l’ambiance")}</h2>
          <label>
            {t("Nom")}
            <input
              required
              maxlength="100"
              value={name()}
              onInput={(event) => setName(event.currentTarget.value)}
            />
          </label>
          <label>
            {t("Étiquettes, séparées par des virgules")}
            <input value={tags()} onInput={(event) => setTags(event.currentTarget.value)} />
          </label>
          <label>
            {t("Genres, séparés par des virgules")}
            <input value={genres()} onInput={(event) => setGenres(event.currentTarget.value)} />
          </label>
          <p class="muted">
            {t(
              "Les étiquettes d’ambiance de la piste priment sur celles de l’album, puis de l’artiste. Sans étiquette d’ambiance, les genres sont utilisés.",
            )}
          </p>
          <div class="settings-actions">
            <button class="primary" disabled={busy()} type="submit">
              {t("Enregistrer")}
            </button>
            <button type="button" onClick={() => setEditing(undefined)}>
              {t("Annuler")}
            </button>
          </div>
        </form>
      </Show>
      <Show when={rule()}>
        {(row) => (
          <>
            <div class="page-heading mood-selection-heading">
              <div>
                <h2>{moodName(row())}</h2>
                <p class="muted">{[...row().tags, ...row().genres].join(" · ")}</p>
              </div>
              <div class="choices">
                <Show when={!row().acoustic}>
                  <IconButton
                    class="icon-button"
                    disabled={library.session()?.account.role === "auditor"}
                    label={t("Modifier l’ambiance")}
                    title={t("Modifier l’ambiance")}
                    onClick={() => edit(row())}
                    icon={<Icon name="edit" />}
                  />
                </Show>
                <button
                  class="icon-button"
                  disabled={
                    busy() ||
                    !current()?.total ||
                    !library.player.canStart(`track:@phemios/${library.source()}/queue`)
                  }
                  aria-label={t("Lire cette ambiance")}
                  title={t("Lire cette ambiance")}
                  onClick={() => void play()}
                >
                  <Icon name="play" />
                </button>
              </div>
            </div>
            <ul class="mood-tracks">
              <For each={current()?.items ?? []}>
                {(item) => (
                  <li>
                    <a href={`#/track/${encodeURIComponent(item.reference)}`}>
                      <Show when={item.release}>
                        {(reference) => <CatalogueArtwork reference={reference()} />}
                      </Show>
                      <span>
                        <strong>{item.title}</strong>
                        <small>{moodReason(item.reason)}</small>
                      </span>
                    </a>
                    <QueueAppend reference={item.reference} title={item.title} />
                    <button
                      class="icon-button"
                      aria-label={t("Lire {0}", item.title)}
                      disabled={!library.player.canStart(item.reference) || library.player.busy()}
                      onClick={() => void library.player.startReference(item.reference)}
                    >
                      <Icon name="play" />
                    </button>
                  </li>
                )}
              </For>
            </ul>
            <Show when={current() && !current()?.total}>
              <EmptyState icon="moods">{t("Aucune piste dans cette ambiance.")}</EmptyState>
            </Show>
            <Show when={(current()?.total ?? 0) > MOOD_PAGE_SIZE || offset()}>
              <nav class="page-controls">
                <button
                  class="icon-button"
                  disabled={!offset()}
                  aria-label={t("Précédent")}
                  onClick={() => pageOffset(Math.max(0, offset() - MOOD_PAGE_SIZE))}
                >
                  <Icon name="back" />
                </button>
                <span>{t("Page {0}", offset() / MOOD_PAGE_SIZE + 1)}</span>
                <button
                  class="icon-button"
                  disabled={offset() + MOOD_PAGE_SIZE >= (current()?.total ?? 0)}
                  aria-label={t("Suivant")}
                  onClick={() => pageOffset(offset() + MOOD_PAGE_SIZE)}
                >
                  <Icon name="forward" />
                </button>
              </nav>
            </Show>
          </>
        )}
      </Show>
      <Show when={library.session() && !response.loading() && !!directory() && !matched().length}>
        <EmptyState icon="moods">{t("Aucune ambiance dans cette sélection.")}</EmptyState>
      </Show>
      <Show when={!library.session()}>
        <EmptyState icon="moods">{t("Aucune piste dans cette ambiance.")}</EmptyState>
      </Show>
    </section>
  );
}
