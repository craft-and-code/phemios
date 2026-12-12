import { IconButton } from "../../packages/ui/IconButton";
import { afterAedeReadContention } from "../library/aede-read-contention";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { createPersonalActions } from "../library/personal-actions";
import { applicationPage } from "../library/application-controls";
import {
  createMoodPlaybackAdmission,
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
import { StickyHeader } from "../components/StickyHeader";
import { SelectionFilterEnd } from "../components/SelectionFilterEnd";
import {
  accountPreferenceOwner,
  interfacePreferences,
  interfaceProfileOwner,
} from "../library/account-preferences";
import { moodColorsKey } from "../library/account-preference-keys";
import { moodInk, parseMoodColors } from "../library/mood-colors";
import { announceSetting } from "../library/saved-settings";
import { AccountNotice } from "../components/AccountNotice";
import { PageLoader } from "../components/PageLoader";
import { batch, createMemo, on, createEffect, createSignal, onCleanup, For, Show } from "solid-js";
import { locale, t } from "../i18n";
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
import { MOOD_PAGE_SIZE, moodHref, type MoodLocation } from "../navigation/mood-route";
import type { createNavigation } from "../navigation/history";

export interface MoodNavigation {
  location: MoodLocation | undefined;
  returnedTrack: string | undefined;
  restoringScroll: boolean;
  navigate: ReturnType<typeof createNavigation>["navigate"];
  onTitle: (value: { id: string; label: string } | undefined) => void;
}

const presetIcons = new Map([
  ["energy", "mood-energy"],
  ["calm", "mood-calm"],
  ["focus", "mood-focus"],
  ["party", "mood-party"],
  ["melancholy", "mood-melancholy"],
  ["@aede/audio/dark", "mood-spectrum-low"],
  ["@aede/audio/bright", "mood-spectrum-high"],
]);
const trackCount = (value: number) =>
  value === 1 ? t("{0} piste", value) : t("{0} pistes", value.toLocaleString(locale()));
function defaultPickerColor(id: string): string {
  const ink = moodInk(id);
  const token = /^var\((--[^)]+)\)$/.exec(ink)?.[1];
  return token
    ? getComputedStyle(document.documentElement).getPropertyValue(token).trim() || "#a4a6a7"
    : ink;
}

/** Personal editable recipes expose every matching criterion and play only matched tracks. */
export function MoodsPage(props: { query: string; navigation: MoodNavigation }) {
  let trackList: HTMLUListElement | undefined;
  const library = useLibrary(),
    [editing, setEditing] = createSignal<{
      id: string;
      initial: MoodDraft;
      colorOnly: boolean;
    }>(),
    [name, setName] = createSignal(""),
    [tags, setTags] = createSignal(""),
    [genres, setGenres] = createSignal(""),
    [colorDraft, setColorDraft] = createSignal<{ value: string | undefined }>(),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [submitting, setSubmitting] = createSignal(false),
    [restoringTracking, setRestoringTracking] = createSignal(false),
    [paging, setPaging] = createSignal<{ id: string; offset: number; revision: string }>();
  const location = () => props.navigation.location;
  const selection = () => {
    const route = location();
    return route && "id" in route ? route : undefined;
  };
  const selected = () => selection()?.id ?? "";
  const offset = () => selection()?.offset ?? 0;
  const showEmpty = () => !!location() && !selection();
  createEffect(
    on(
      selected,
      () => {
        setEditing(undefined);
        setPaging(undefined);
      },
      { defer: true },
    ),
  );
  const owner = createMemo(() => ({
    session: library.session(),
    source: library.source(),
    visibility: library.parental.viewScope(),
  }));
  const profileOwner = () => accountPreferenceOwner(owner().session, owner().source);
  const [colorRevision, setColorRevision] = createSignal(0);
  const reloadColors = () => setColorRevision((revision) => revision + 1);
  window.addEventListener("phemios-settings-loaded", reloadColors);
  onCleanup(() => window.removeEventListener("phemios-settings-loaded", reloadColors));
  const colors = createMemo(() => {
    colorRevision();
    const identity = profileOwner();
    if (!identity || identity !== interfaceProfileOwner()) return new Map<string, string>();
    const raw = interfacePreferences.getItem(moodColorsKey);
    return parseMoodColors(raw === null ? {} : JSON.parse(raw));
  });
  const color = () => {
    const draft = colorDraft(),
      editor = editing();
    return draft ? draft.value : editor ? colors().get(editor.id) : undefined;
  };
  const capturePlayback = createMoodPlaybackAdmission(owner, selected);
  const readKey = createMemo(
    () => {
      const page = paging();
      return {
        session: owner().session,
        source: owner().source,
        owner: owner(),
        selected: selected(),
        offset: offset(),
        expected: page && page.id === selected() && page.offset === offset() ? page.revision : "",
      };
    },
    undefined,
    {
      equals: (a, b) =>
        a.owner === b.owner &&
        a.selected === b.selected &&
        a.offset === b.offset &&
        a.expected === b.expected,
    },
  );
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
    if (!offset()) return refresh();
    pageOffset(0);
  }
  const actions = createPersonalActions(
    () => "moods",
    library.session,
    library.source,
    () => {
      setPaging(undefined);
      setEditing(undefined);
      setName("");
      setTags("");
      setGenres("");
      setColorDraft(undefined);
      setError("");
      setBusy(false);
      setSubmitting(false);
      setRestoringTracking(false);
    },
  );
  const rule = () => directory()?.find((mood) => mood.rule.id === selected())?.rule;
  const title = createMemo(() => {
    const value = rule();
    return value ? { id: value.id, label: moodName(value) } : undefined;
  });
  createEffect(() => props.navigation.onTitle(title()));
  onCleanup(() => props.navigation.onTitle(undefined));
  const matched = createMemo(() =>
    (directory() ?? []).filter((mood) =>
      moodSearch({ ...mood.rule, name: moodName(mood.rule) }, props.query),
    ),
  );
  const cards = createKeyedRows(matched, (mood) => mood.rule.id);
  const populated = createMemo(() => cards.keys().filter((id) => cards.row(id)().count > 0));
  const empty = createMemo(() => cards.keys().filter((id) => cards.row(id)().count === 0));
  const loading = () => response.loading() && !current();
  const returnedTrack = () => props.navigation.returnedTrack;
  let focusedTrack: string | undefined;
  createEffect(() => {
    const reference = returnedTrack();
    if (!reference) focusedTrack = undefined;
    if (
      !reference ||
      props.navigation.restoringScroll ||
      focusedTrack === reference ||
      !current()?.items.some((item) => item.reference === reference)
    )
      return;
    const frame = requestAnimationFrame(() => {
      const link = trackList?.querySelector<HTMLAnchorElement>(
        `[data-mood-track="${CSS.escape(reference)}"]`,
      );
      if (!link) return;
      focusedTrack = reference;
      link.focus({ preventScroll: true });
    });
    onCleanup(() => cancelAnimationFrame(frame));
  });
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
  const extractionActive = () => {
    const job = featureJob();
    return !!job && (job.status === "queued" || job.status === "running");
  };
  const canExtract = () =>
    hasWebServices() &&
    !!currentReply()?.extractable &&
    library.session()?.account.role === "admin";
  async function extract() {
    const admitted = actions.capture(),
      source = library.source();
    if (
      !admitted() ||
      !canExtract() ||
      submitting() ||
      extractionActive() ||
      !current()?.acoustic?.missing
    )
      return false;
    setSubmitting(true);
    setError("");
    try {
      await library.tasks.features(source);
      return admitted();
    } catch (failure) {
      if (admitted()) setError(String(failure));
      return false;
    } finally {
      if (admitted()) setSubmitting(false);
    }
  }
  async function stopFeatures() {
    const current = actions.capture(),
      job = featureJob();
    if (!current() || !canExtract() || !job || !extractionActive()) return false;
    setError("");
    try {
      await library.tasks.cancel(job.task_id, job.source);
      return current();
    } catch (failure) {
      if (current()) setError(String(failure));
      return false;
    }
  }
  function pageOffset(next: number) {
    const id = selected();
    if (!id) return;
    batch(() => {
      setPaging(
        next ? { id, offset: next, revision: current()?.selection_revision ?? "" } : undefined,
      );
      props.navigation.navigate(moodHref(id, next), { replace: true, resetScroll: true });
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
    if (!current() || !canExtract() || !featureJob()?.tracking_error || restoringTracking())
      return false;
    const source = library.source();
    setRestoringTracking(true);
    setError("");
    try {
      await library.tasks.restore(source);
      return current() && !featureJob()?.tracking_error;
    } catch (failure) {
      if (current()) setError(String(failure));
      return false;
    } finally {
      if (current()) setRestoringTracking(false);
    }
  }
  function edit(rule?: MoodRule) {
    const id = rule?.id ?? `custom:${crypto.randomUUID()}`;
    const initial = {
      name: rule ? moodName(rule) : "",
      tags: rule?.tags.join(", ") ?? "",
      genres: rule?.genres.join(", ") ?? "",
    };
    setName(initial.name);
    setTags(initial.tags);
    setGenres(initial.genres);
    setColorDraft(undefined);
    setEditing({ id, initial, colorOnly: !!rule?.acoustic });
  }
  async function save() {
    const admitted = actions.capture(),
      session = library.session(),
      source = library.source(),
      editor = editing();
    if (!admitted() || !session || !editor || session.account.role === "auditor" || busy())
      return false;
    const update = editor.colorOnly
      ? undefined
      : moodRuleUpdate(editor.id, { name: name(), tags: tags(), genres: genres() }, editor.initial);
    const draft = colorDraft();
    setError("");
    if (!update && !draft) {
      setEditing(undefined);
      return true;
    }
    setBusy(true);
    try {
      if (update) await requestAede("/api/me/v1/moods", {}, "PUT", update, source, session);
      if (draft) await library.savedSettings.whenHydrated();
      if (!admitted()) return false;
      if (draft && draft.value !== colors().get(editor.id)) {
        if (profileOwner() !== interfaceProfileOwner())
          throw Error(t("Synchronisation des préférences indisponible."));
        const next = new Map(colors());
        if (draft.value) next.set(editor.id, draft.value);
        else next.delete(editor.id);
        const values = Object.fromEntries(next);
        parseMoodColors(values);
        const raw = JSON.stringify(values);
        interfacePreferences.setItem(moodColorsKey, raw);
        reloadColors();
        announceSetting(moodColorsKey, raw);
      }
      const stillEditing = editing() === editor;
      if (stillEditing) setEditing(undefined);
      if (!update) return true;
      if (selected() === editor.id) void reloadFirstPage(response.refetchAfterWrite);
      else if (!stillEditing) {
        if (readKey().expected) setPaging(undefined);
        else void response.refetchAfterWrite();
      } else props.navigation.navigate(moodHref(editor.id), { resetScroll: true });
      return true;
    } catch (failure) {
      if (admitted()) setError(String(failure));
      return false;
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
      return false;
    setBusy(true);
    setError("");
    try {
      const source = library.source(),
        session = library.session(),
        mood = selected(),
        selection = current(),
        audio = !!currentReply()?.audio;
      if (!session || !selection?.total) return false;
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
      return admitted() && stillInMood() && !library.player.error();
    } catch (failure) {
      if (admitted() && stillInMood()) setError(String(failure));
      return false;
    } finally {
      if (admitted()) setBusy(false);
    }
  }
  library.applicationControls.register("moods", async (command, admission) => {
    if (owner().session !== admission.owner || owner().source !== admission.source)
      throw Error("Phémios account changed");
    const page = current(),
      limit = command.limit ?? 20;
    const job = featureJob();
    if (command.operation === "status")
      return {
        mood: selected() || null,
        offset: offset(),
        busy: busy() || response.loading(),
        audio: page?.acoustic ?? null,
        extraction: job ? { task_id: job.task_id, status: job.status } : null,
        error: (error() || response.error()).slice(0, 512),
      };
    if (
      command.operation === "extract" ||
      command.operation === "stop_extraction" ||
      command.operation === "retry_tracking"
    ) {
      if (!canExtract()) throw Error("Mood extraction is unavailable for this account or source");
      const action =
        command.operation === "extract"
          ? extract
          : command.operation === "stop_extraction"
            ? stopFeatures
            : retryFeatureTracking;
      if (!(await action())) throw Error(error() || "This extraction operation is unavailable");
      return { accepted: true };
    }
    const rules = directory();
    if (!rules) throw Error(response.error() || "The mood directory is still loading");
    if (command.operation === "list")
      return applicationPage(
        rules.map(({ rule, count }) => ({
          ...rule,
          label: moodName(rule),
          tracks: count,
          colour: colors().get(rule.id) ?? null,
        })),
        command.offset ?? 0,
        limit,
      );
    if (command.operation === "tracks") {
      if (!selected() || !page) throw Error("Open an atmosphere to read its tracks");
      const start = command.offset ?? page.offset;
      if (
        start < page.offset ||
        start > page.total ||
        (start >= page.offset + page.items.length && start < page.total)
      )
        throw Error("Open the corresponding mood page before reading this offset");
      const result = applicationPage(page.items, start - page.offset, limit);
      const next = start + result.items.length;
      return {
        ...result,
        mood: selected(),
        offset: start,
        total: page.total,
        next_offset: next < page.total ? next : null,
      };
    }
    if (command.operation === "show_empty") {
      props.navigation.navigate("#/moods?empty=1", { resetScroll: true });
      return { shown: true };
    }
    if (command.operation === "play") {
      if (!(await play()))
        throw Error(error() || library.player.error() || "The atmosphere could not start");
      return { playing: selected() };
    }
    const match = command.id ? rules.find(({ rule }) => rule.id === command.id)?.rule : undefined;
    if (command.id && !match) throw Error("Unknown mood");
    if (command.operation === "open" && match) {
      const next = command.offset ?? 0;
      if (match.id === selected()) pageOffset(next);
      else props.navigation.navigate(moodHref(match.id, next), { resetScroll: true });
      return { mood: match.id, offset: next };
    }
    if (command.operation !== "set" && command.operation !== "set_colour")
      throw Error("Invalid mood operation");
    if (admission.owner.account.role === "auditor" || busy() || editing())
      throw Error("Finish the current mood edit before changing a rule");
    if (command.operation === "set" && match?.acoustic)
      throw Error("Acoustic mood criteria are fixed; use set_colour");
    if (command.operation === "set_colour" && !match) throw Error("An existing mood is required");
    const nextName = command.name ?? (match && moodName(match));
    const nextTags = command.tags ?? match?.tags ?? [],
      nextGenres = command.genres ?? match?.genres ?? [];
    if (
      command.operation === "set" &&
      (!nextName?.trim() || nextName.length > 100 || (!nextTags.length && !nextGenres.length))
    )
      throw Error("A mood requires a name and at least one tag or genre");
    edit(match);
    const id = editing()!.id;
    if (command.operation === "set_colour") setColorDraft({ value: command.colour?.toLowerCase() });
    else {
      setName(nextName!.trim());
      setTags(nextTags.join(", "));
      setGenres(nextGenres.join(", "));
    }
    if (!(await save())) throw Error(error() || "The mood could not be saved");
    return { mood: id };
  });
  function moodCards(ids: () => string[]) {
    return (
      <For each={ids()}>
        {(id) => {
          const mood = cards.row(id);
          const customColor = () => colors().get(id);
          return (
            <a
              class="mood-card"
              classList={{ "mood-card-custom-color": customColor() !== undefined }}
              href={moodHref(id)}
              data-navigation-top
              style={{ "--mood-ink": customColor() ?? moodInk(id) }}
            >
              <span class="mood-card-icon">
                <Icon name={presetIcons.get(id) ?? "moods"} />
              </span>
              <span class="mood-card-label">
                <strong>{moodName(mood().rule)}</strong>
                <small>{trackCount(mood().count)}</small>
              </span>
            </a>
          );
        }}
      </For>
    );
  }
  return (
    <section
      class="page result-page moods-page"
      data-navigation-loading={loading() ? "" : undefined}
      data-navigation-height-confirmed={current() || response.error() ? "" : undefined}
    >
      <StickyHeader separator={!selected()} visible={!!library.session()}>
        <Show
          when={selected()}
          fallback={
            <>
              <h1 class="sr-only">{t("Ambiances")}</h1>
              <div class="selection-filter-row">
                <SelectionFilterEnd
                  count={
                    directory() ? (showEmpty() ? matched().length : populated().length) : undefined
                  }
                >
                  <IconButton
                    class="icon-button"
                    disabled={library.session()?.account.role === "auditor"}
                    label={t("Créer une ambiance")}
                    onClick={() => edit()}
                    icon={<Icon name="plus" />}
                  />
                </SelectionFilterEnd>
              </div>
            </>
          }
        >
          <div class="page-heading mood-selection-heading">
            <div class="mood-heading">
              <h1>{title()?.label ?? t("Ambiances")}</h1>
              <Show when={current()}>
                {(page) => (
                  <p class="muted" role="status">
                    {trackCount(page().total)}
                  </p>
                )}
              </Show>
            </div>
            <div class="choices">
              <Show when={rule()}>
                {(row) => (
                  <>
                    <IconButton
                      class="icon-button"
                      disabled={library.session()?.account.role === "auditor"}
                      label={
                        row().acoustic
                          ? t("Modifier la couleur de l’ambiance")
                          : t("Modifier l’ambiance")
                      }
                      onClick={() => edit(row())}
                      icon={<Icon name={row().acoustic ? "palette" : "edit"} />}
                    />
                    <Show when={!!current()?.total}>
                      <button
                        type="button"
                        class="primary"
                        disabled={
                          busy() ||
                          library.session()?.account.role === "auditor" ||
                          library.player.busy() ||
                          !library.player.canStart(`track:@phemios/${library.source()}/queue`)
                        }
                        onClick={() => void play()}
                      >
                        <Icon name="play" /> {t("Lire cette ambiance")}
                      </button>
                    </Show>
                  </>
                )}
              </Show>
            </div>
          </div>
        </Show>
      </StickyHeader>
      <AccountNotice />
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
        {(editor) => (
          <form
            class="settings-card mood-editor"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <h2>
              {editor().colorOnly
                ? t("Modifier la couleur de l’ambiance")
                : t("Critères de l’ambiance")}
            </h2>
            <Show when={!editor().colorOnly}>
              <label>
                {t("Nom")}
                <input
                  required
                  maxlength="100"
                  disabled={busy()}
                  value={name()}
                  onInput={(event) => setName(event.currentTarget.value)}
                />
              </label>
            </Show>
            <div class="mood-color-editor">
              <div>
                <label>
                  {t("Couleur de la carte")}
                  <input
                    type="color"
                    disabled={busy()}
                    value={color() ?? defaultPickerColor(editor().id)}
                    onInput={(event) => setColorDraft({ value: event.currentTarget.value })}
                  />
                </label>
                <button
                  type="button"
                  disabled={busy() || color() === undefined}
                  onClick={() => setColorDraft({ value: undefined })}
                >
                  {t("Couleur par défaut")}
                </button>
              </div>
              <div
                class="mood-card mood-color-preview"
                classList={{ "mood-card-custom-color": color() !== undefined }}
                style={{ "--mood-ink": color() ?? moodInk(editor().id) }}
              >
                <span class="mood-card-icon">
                  <Icon name={presetIcons.get(editor().id) ?? "moods"} />
                </span>
                <span class="mood-card-label">
                  <strong>{name() || t("Aperçu")}</strong>
                </span>
              </div>
            </div>
            <Show when={!editor().colorOnly}>
              <label>
                {t("Étiquettes, séparées par des virgules")}
                <input
                  disabled={busy()}
                  value={tags()}
                  onInput={(event) => setTags(event.currentTarget.value)}
                />
              </label>
              <label>
                {t("Genres, séparés par des virgules")}
                <input
                  disabled={busy()}
                  value={genres()}
                  onInput={(event) => setGenres(event.currentTarget.value)}
                />
              </label>
              <p class="muted">
                {t(
                  "Les étiquettes d’ambiance de la piste priment sur celles de l’album, puis de l’artiste. Sans étiquette d’ambiance, les genres sont utilisés.",
                )}
              </p>
            </Show>
            <div class="settings-actions">
              <button class="primary" disabled={busy()} type="submit">
                {t("Enregistrer")}
              </button>
              <button type="button" onClick={() => setEditing(undefined)}>
                {t("Annuler")}
              </button>
            </div>
          </form>
        )}
      </Show>
      <Show when={!selected() && directory()}>
        <div class="mood-cards">{moodCards(populated)}</div>
        <Show when={!populated().length && (!empty().length || !showEmpty())}>
          <EmptyState icon="moods">
            {empty().length
              ? t("Aucune ambiance avec des pistes.")
              : t("Aucune ambiance dans cette sélection.")}
          </EmptyState>
        </Show>
        <Show when={empty().length}>
          <button
            type="button"
            class="quiet mood-empty-toggle"
            aria-expanded={showEmpty()}
            aria-controls="empty-moods"
            onClick={() =>
              props.navigation.navigate(showEmpty() ? "#/moods" : "#/moods?empty=1", {
                replace: true,
                preserveScroll: true,
              })
            }
          >
            <Icon name={showEmpty() ? "chevron-up" : "chevron-down"} />
            {showEmpty()
              ? t("Masquer les ambiances vides ({0})", empty().length.toLocaleString(locale()))
              : t("Afficher les ambiances vides ({0})", empty().length.toLocaleString(locale()))}
          </button>
          <div class="mood-cards" id="empty-moods" hidden={!showEmpty()}>
            <Show when={showEmpty()}>{moodCards(empty)}</Show>
          </div>
        </Show>
        <Show when={current()?.acoustic}>
          <MoodFeatures
            identity={library.session()}
            coverage={current()?.acoustic}
            {...(featureJob() ? { job: featureJob()! } : {})}
            admin={canExtract()}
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
      </Show>
      <Show when={selected() && current()}>
        <ul
          class="mood-tracks"
          ref={(element) => {
            trackList = element;
          }}
        >
          <For each={current()?.items ?? []}>
            {(item) => (
              <li classList={{ "mood-track-returned": returnedTrack() === item.reference }}>
                <a
                  data-mood-track={item.reference}
                  href={`#/track/${encodeURIComponent(item.reference)}`}
                >
                  <Show when={item.release}>
                    {(reference) => <CatalogueArtwork reference={reference()} />}
                  </Show>
                  <strong>{item.title}</strong>
                  <small>{moodReason(item.reason)}</small>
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
      </Show>
      <Show when={!library.session()}>
        <EmptyState icon="moods">{t("Aucune piste dans cette ambiance.")}</EmptyState>
      </Show>
    </section>
  );
}
