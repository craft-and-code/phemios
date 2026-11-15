import { AdvancedSelectionPicker } from "../components/AdvancedSelectionPicker";
import { SearchInput } from "../components/SearchField";
import { VisualRuleEditor } from "../components/VisualRuleEditor";
import { projectRule } from "../library/query-editor";
import { saveCollectionSearch } from "../library/collection-search";
import { createMemo, createSignal, onCleanup, For, Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { requestAede } from "../platform/desktop";
import { advancedExpression, queryCommand, type SearchCriteria } from "../library/advanced-search";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { readAdvancedTrackPage } from "../library/advanced-track-read";
import { combinedTrackReader } from "../library/combined-tracks";
import { createKeyedRows } from "../library/keyed-rows";
import { TrackResults } from "../components/TrackResults";
import { SelectionCollection } from "../components/SelectionCollection";
import { StarRating } from "../components/StarRating";
import { Feedback } from "../components/Feedback";
import { EmptyState } from "../components/EmptyState";
import { ActionButton } from "../components/ActionButton";
import { Pagination } from "../components/Pagination";
/** Explicit submissions share Aède's owner-private evaluator and bounded catalog paging. */
export function AdvancedSearchPage(props: { onNavigate: (hash: string) => void }) {
  const library = useLibrary(),
    { criteria, setCriteria, submitted, offset, setOffset } = library.advancedSearch,
    [error, setError] = createSignal(""),
    [editingBusy, setEditingBusy] = createSignal(false);
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  const edit = library.advancedSearch.collection;
  const projection = library.advancedSearch.projection;
  const currentEdit =
    (held: NonNullable<ReturnType<typeof edit>>, document = projection()?.document) =>
    () =>
      alive &&
      edit() === held &&
      projection()?.document === document &&
      (held.target.source === "local" ? library.localSession() : library.serverSession()) ===
        held.target.owner;
  async function updateCollection() {
    const held = edit(),
      draft = projection();
    if (!held || !draft || editingBusy()) return;
    const current = currentEdit(held, draft.document);
    setEditingBusy(true);
    setError("");
    try {
      const saved = await saveCollectionSearch(held.target, draft.document, current);
      if (saved && current()) {
        library.advancedSearch.reset();
        props.onNavigate("#/collections");
      }
    } catch (failure) {
      if (current()) setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (alive) setEditingBusy(false);
    }
  }

  const text = (field: string, value: string) =>
    setCriteria((old) => ({ ...old, text: { ...old.text, [field]: value } }));
  const bound = (field: string, index: number, value: string) =>
    setCriteria((old) => {
      const bounds: [string, string] = [...(old.ranges[field] ?? ["", ""])];
      bounds[index] = value;
      return { ...old, ranges: { ...old.ranges, [field]: bounds } };
    });
  async function startVisual() {
    const source = library.source(),
      owner = library.session();
    if (!owner || editingBusy()) return;
    const current = () => alive && library.source() === source && library.session() === owner;
    setEditingBusy(true);
    setError("");
    try {
      const value = await projectRule(
        { expression: advancedExpression(criteria()) || '""' },
        source,
        owner,
        current,
      );
      if (value && current()) library.advancedSearch.startVisual(value, source, owner);
    } catch (failure) {
      if (current()) setError(String(failure));
    } finally {
      if (alive) setEditingBusy(false);
    }
  }
  async function submit() {
    const draft = projection(),
      scope = library.advancedSearch.visualScope();
    if (draft && scope) {
      if (editingBusy()) return;
      const current = () =>
        alive &&
        projection()?.document === draft.document &&
        (scope.source === "local" ? library.localSession() : library.serverSession()) ===
          scope.owner;
      setEditingBusy(true);
      setError("");
      try {
        const compiled = await projectRule(
          { document: draft.document },
          scope.source,
          scope.owner,
          current,
        );
        if (compiled && current()) library.advancedSearch.submit(compiled.expression);
      } catch (failure) {
        if (current()) setError(String(failure));
      } finally {
        if (alive) setEditingBusy(false);
      }
      return;
    }
    try {
      library.advancedSearch.submit(advancedExpression(criteria()));
      setError("");
    } catch (failure) {
      setError(String(failure));
    }
  }
  const reader = createMemo(() => {
    const saved = submitted(),
      sources = library
        .trackSources()
        .filter(
          (source) =>
            !library.advancedSearch.visualScope() ||
            source.source === library.advancedSearch.visualScope()?.source,
        );
    if (!saved || !sources.length) return;
    const owners = { local: library.localSession(), server: library.serverSession() };
    return combinedTrackReader(sources, (source, at, admitted) =>
      readAdvancedTrackPage(
        requestAede,
        source,
        saved.expression,
        at,
        () => owners[source],
        () =>
          admitted() &&
          submitted() === saved &&
          owners[source] ===
            (source === "local" ? library.localSession() : library.serverSession()),
      ),
    );
  });
  const viewWindow = createMemo(() => ({
    offset: offset(),
    request: submitted(),
    local: library.localSession(),
    server: library.serverSession(),
    policy: library.parental.viewScope(),
  }));
  const resultRead = createDiagnosticRead(
    () => {
      const read = reader(),
        window = viewWindow(),
        request = window.request;
      return read && request ? { read, offset: window.offset, request, window } : false;
    },
    async (key, admission) => {
      const scope = library.advancedSearch.scope(),
        request = key.request,
        expression = request.expression;
      const cached = library.advancedSearch.cached(expression, key.offset);
      if (cached) return cached;
      const value = await key.read(key.offset, 50, admission.current);
      if (admission.current())
        library.advancedSearch.remember(scope, expression, key.offset, value, request);
      return value;
    },
    { retainWithin: (key) => key.window, retainOnError: true },
  );
  const results = resultRead.current;
  const rows = createKeyedRows(
    () => results()?.items ?? [],
    (track) => track.reference,
  );

  const field = (id: string, label: string) => (
    <label>
      {t(label)}
      <SearchInput
        value={criteria().text[id] ?? ""}
        onInput={(e) => text(id, e.currentTarget.value)}
      />
    </label>
  );
  const range = (id: string, label: string) => (
    <label>
      {t(label)}
      <span class="search-range">
        <input
          type="number"
          min="0"
          step="any"
          aria-label={t("{0} · minimum", t(label))}
          placeholder={t("Min")}
          value={criteria().ranges[id]?.[0] ?? ""}
          onInput={(e) => bound(id, 0, e.currentTarget.value)}
        />
        <span>—</span>
        <input
          type="number"
          min="0"
          step="any"
          aria-label={t("{0} · maximum", t(label))}
          placeholder={t("Max")}
          value={criteria().ranges[id]?.[1] ?? ""}
          onInput={(e) => bound(id, 1, e.currentTarget.value)}
        />
      </span>
    </label>
  );
  const flag = (id: "favourite" | "lossless" | "compilation", label: string) => (
    <div>
      <span class="search-field-label">{t(label)}</span>
      <div class="choices">
        <For
          each={
            [
              ["", "Tous"],
              ["true", "Oui"],
              ["false", "Non"],
            ] as const
          }
        >
          {([value, caption]) => (
            <button
              type="button"
              aria-pressed={criteria()[id] === value}
              onClick={() => setCriteria((old) => ({ ...old, [id]: value }))}
            >
              {t(caption)}
            </button>
          )}
        </For>
      </div>
    </div>
  );
  return (
    <section class="page advanced-search-page" aria-label={t("Recherche avancée")}>
      <Show when={!library.trackSources().length}>
        <p class="notice account-notice">{t("Connectez Aède pour consulter toutes les pistes.")}</p>
      </Show>
      <Show when={edit()}>
        {(held) => (
          <div class="collection-search-heading">
            <h2>{t("Modifier la collection « {0} »", held().target.name)}</h2>
            <p>
              {t(
                "Les critères ci-dessous proviennent de la règle enregistrée. Mettre à jour conserve la même collection.",
              )}
            </p>
          </div>
        )}
      </Show>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Show
          when={projection()}
          fallback={
            <>
              {" "}
              <div class="settings-actions">
                <ActionButton
                  type="button"
                  icon="plus"
                  busy={editingBusy()}
                  disabled={!library.session()}
                  onClick={() => void startVisual()}
                >
                  {t("Construire une règle avancée")}
                </ActionButton>
              </div>
              <div class="advanced-search-fields">
                <fieldset class="settings-card">
                  <legend>{t("Catalogue")}</legend>
                  <div class="settings-field-grid">
                    {field("title", "Titre")}
                    {field("artist", "Artiste")}
                    {field("album", "Album")}
                    {field("albumartist", "Artiste d’album")}
                    {range("year", "Année")}
                    {field("genre", "Genre")}
                    {field("label", "Label")}
                    {field("work", "Œuvre")}
                    {field("movement", "Mouvement")}
                    {field("recording", "Enregistrement")}
                    {field("releasegroup", "Groupe de parutions")}
                    {field("with", "Collaboration avec")}
                    {field("composer", "Compositeur")}
                    {field("performer", "Interprète")}
                    {field("instrument", "Instrument")}
                    {field("comment", "Commentaire du fichier")}
                    {flag("compilation", "Compilation")}
                  </div>
                </fieldset>
                <fieldset class="settings-card">
                  <legend>{t("Fichiers audio")}</legend>
                  <div class="choices formats">
                    <For each={["flac", "wav", "aiff", "mp3", "mp4", "ogg", "wv", "ape"]}>
                      {(format) => (
                        <button
                          type="button"
                          aria-pressed={criteria().formats.includes(format)}
                          onClick={() =>
                            setCriteria((old) => ({
                              ...old,
                              formats: old.formats.includes(format)
                                ? old.formats.filter((v) => v !== format)
                                : [...old.formats, format],
                            }))
                          }
                        >
                          {format.toUpperCase()}
                        </button>
                      )}
                    </For>
                  </div>
                  <div class="settings-field-grid">
                    {range("samplerate", "Fréquence · Hz")}
                    {range("bitdepth", "Profondeur · bits")}
                    {range("channels", "Canaux")}
                    {range("bitrate", "Débit · kb/s")}
                    {range("duration", "Durée · secondes")}
                    {range("size", "Taille · Mio")}
                    {field("path", "Chemin du fichier")}
                    {flag("lossless", "Sans perte")}
                  </div>
                </fieldset>
                <fieldset class="settings-card">
                  <legend>{t("Vos annotations")}</legend>
                  <div class="choices annotation-scope">
                    <For
                      each={
                        [
                          ["any", "Tous les niveaux"],
                          ["artist", "Artiste"],
                          ["album", "Album"],
                          ["track", "Piste"],
                        ] as const
                      }
                    >
                      {([value, caption]) => (
                        <button
                          type="button"
                          aria-pressed={criteria().scope === value}
                          onClick={() =>
                            setCriteria((old) => ({
                              ...old,
                              scope: value as SearchCriteria["scope"],
                            }))
                          }
                        >
                          {t(caption)}
                        </button>
                      )}
                    </For>
                  </div>
                  <div class="settings-field-grid">
                    <div>
                      <span class="search-field-label">{t("Note minimale")}</span>
                      <StarRating
                        value={Number(criteria().ranges.rating?.[0]) || null}
                        label={t("Note minimale")}
                        onChange={(value) => bound("rating", 0, value ? String(value) : "")}
                      />
                    </div>
                    <div>
                      <span class="search-field-label">{t("Note maximale")}</span>
                      <StarRating
                        value={Number(criteria().ranges.rating?.[1]) || null}
                        label={t("Note maximale")}
                        onChange={(value) => bound("rating", 1, value ? String(value) : "")}
                      />
                    </div>
                    {field("tag", "Étiquettes · séparées par des virgules")}
                    {field("note", "Note personnelle")}
                    {range("played", "Nombre d’écoutes")}
                    {flag("favourite", "Favoris")}
                  </div>
                </fieldset>
              </div>
            </>
          }
        >
          {(value) => (
            <>
              <Show
                when={
                  library.advancedSearch.visualScope() &&
                  value().fields.some((field) => field.name === "member")
                }
              >
                <AdvancedSelectionPicker
                  source={library.advancedSearch.visualScope()!.source}
                  owner={library.advancedSearch.visualScope()!.owner}
                  value={value().document.root}
                  disabled={editingBusy()}
                  onChange={library.advancedSearch.setRule}
                />
              </Show>
              <VisualRuleEditor
                value={value().document.root}
                schema={value()}
                disabled={editingBusy()}
                onChange={library.advancedSearch.setRule}
              />
            </>
          )}
        </Show>
        <div class="advanced-search-actions">
          <ActionButton
            type="button"
            disabled={editingBusy()}
            onClick={() => {
              if (edit()) library.advancedSearch.resetCollectionDraft();
              else library.advancedSearch.reset();
              setError("");
            }}
          >
            {t("Réinitialiser")}
          </ActionButton>
          <Show when={edit()}>
            <ActionButton
              type="button"
              disabled={editingBusy()}
              onClick={() => {
                library.advancedSearch.reset();
                props.onNavigate("#/collections");
              }}
            >
              {t("Annuler la modification")}
            </ActionButton>
            <ActionButton
              type="button"
              class="primary"
              busy={editingBusy()}
              icon="check"
              onClick={() => void updateCollection()}
            >
              {t("Mettre à jour la collection")}
            </ActionButton>
          </Show>
          <ActionButton
            type="submit"
            class="primary"
            icon="search"
            busy={resultRead.loading()}
            disabled={!library.trackSources().length || editingBusy()}
          >
            {t("Rechercher")}
          </ActionButton>
        </div>
      </form>
      <Feedback error message={error()} onClose={() => setError("")} />

      <Show when={resultRead.error()}>
        <Feedback error message={String(resultRead.error())} />
      </Show>
      <Show when={submitted()?.expression}>
        {(expression) => (
          <details>
            <summary>{t("Commande Aède")}</summary>
            <p>
              <code>{queryCommand(expression())}</code>
            </p>
          </details>
        )}
      </Show>
      <Show when={submitted() && results()}>
        {(_value) => (
          <>
            <div class="section-heading">
              <p>
                {t(results()!.total === 1 ? "{0} résultat" : "{0} résultats", results()!.total)}
              </p>
              <Show when={results()!.total > 50}>
                <Pagination
                  offset={offset()}
                  size={50}
                  total={results()!.total}
                  count={rows.keys().length}
                  busy={resultRead.pending()}
                  onOffset={setOffset}
                  compact
                />
              </Show>
              <Show when={!edit()}>
                <SelectionCollection
                  source={library.advancedSearch.visualScope()?.source ?? library.source()}
                  expression={submitted()!.expression}
                  disabled={!results()!.total}
                />
              </Show>
            </div>
            <For each={results()!.unavailable}>
              {(issue) => <Feedback error message={issue.error} />}
            </For>
            <Show when={!results()!.items.length}>
              <EmptyState icon="search">{t("Aucune piste dans cette recherche.")}</EmptyState>
            </Show>
            <ol class="track-list">
              <For each={rows.keys()}>
                {(reference, index) => {
                  const track = rows.row(reference);
                  return (
                    <TrackResults
                      track={track()}
                      number={offset() + index() + 1}
                      origin
                      onPlay={() => void library.player.startReference(reference)}
                      context={<small>{track().album_title ?? t("Sans album")}</small>}
                    />
                  );
                }}
              </For>
            </ol>
          </>
        )}
      </Show>
    </section>
  );
}
