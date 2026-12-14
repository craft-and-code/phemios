import { batch, createEffect, createMemo, createSignal, on, onCleanup, Show } from "solid-js";
import { AccountNotice } from "../components/AccountNotice";
import {
  ClassicCollectionForm,
  CollectionCreationView,
} from "../components/CollectionCreationView";
import { CollectionWorkshopView } from "../components/CollectionWorkshopView";
import { movesListItem } from "../components/list-insertion";
import { CollectionWorkshopDialog } from "../components/CollectionWorkshopDialog";
import { CatalogueArtwork } from "../components/CatalogueArtwork";
import { Feedback } from "../components/Feedback";
import { t } from "../i18n";
import {
  CatalogueFacetPublicationChanged,
  readTrackGenreFacets,
} from "../library/catalogue-facets";
import { createManualCollection } from "../library/collection-content";
import { createSavedCollection, saveWorkshopCollection } from "../library/collection-save";
import {
  randomWorkshopTrack,
  workshopDraw,
  workshopExpression,
  workshopManualRule,
  workshopPageSize,
  workshopTrackLimit,
  type WorkshopIdea,
} from "../library/collection-workshop";
import {
  nextWorkshopPage,
  readWorkshopPage,
  sameWorkshopPage,
  WorkshopCatalogueChanged,
} from "../library/collection-workshop-read";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { reorderObjects } from "../library/object-list";
import type { AccountSession } from "../library/server";
import { sourceLabel, type SourceId } from "../library/sources";
import type { CatalogTrack } from "../library/track-page";
import { collectionHref } from "../navigation/collection-menu";

type WorkshopOwner = {
  source: SourceId;
  owner: AccountSession;
  policy: ReturnType<ReturnType<typeof useLibrary>["parental"]["viewScope"]>;
};

/** The atelier owns a private draft for one source, account and catalogue visibility scope. */
export function CollectionWorkshopPage(props: {
  initialMode?: "workshop" | "classic";
  onNavigate: (hash: string) => void;
}) {
  const library = useLibrary();
  const scope = createMemo(() => {
    const owner = library.session();
    const source = library.source();
    const policy = library.parental.viewScope(source);
    return owner && owner.account.role !== "auditor" ? { source, owner, policy } : undefined;
  });
  return (
    <Show
      when={scope()}
      keyed
      fallback={
        <section class="page">
          <a class="phemios-button" href="#/collections">
            {t("Retour aux collections")}
          </a>
          <AccountNotice connected={!!library.session()} />
          <Feedback
            persistent
            message={library.session() ? t("Ce compte est en lecture seule.") : ""}
          />
        </section>
      }
    >
      {(held) => (
        <CollectionCreationSession
          held={held}
          initialMode={props.initialMode ?? "workshop"}
          onNavigate={props.onNavigate}
        />
      )}
    </Show>
  );
}

function CollectionCreationSession(props: {
  held: WorkshopOwner;
  initialMode: "workshop" | "classic";
  onNavigate: (hash: string) => void;
}) {
  const [mode, setMode] = createSignal(props.initialMode);
  const [savingClassic, setSavingClassic] = createSignal(false);
  return (
    <CollectionCreationView
      mode={mode()}
      onMode={setMode}
      busy={savingClassic()}
      workshop={<CollectionWorkshopSession held={props.held} onNavigate={props.onNavigate} />}
      classic={
        <ClassicCollectionDraft
          held={props.held}
          busy={savingClassic()}
          onBusy={setSavingClassic}
          onClose={() => props.onNavigate("#/collections")}
        />
      }
    />
  );
}

function ClassicCollectionDraft(props: {
  held: WorkshopOwner;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const library = useLibrary();
  const [name, setName] = createSignal("");
  const [kind, setKind] = createSignal<"smart" | "manual">("smart");
  const [expression, setExpression] = createSignal("");
  const [freeze, setFreeze] = createSignal(false);
  const [error, setError] = createSignal("");
  const { owner, source, policy } = props.held;
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  const current = () =>
    alive &&
    owner === library.session() &&
    source === library.source() &&
    policy === library.parental.viewScope(source);
  async function save() {
    if (props.busy || !current()) return;
    props.onBusy(true);
    setError("");
    try {
      if (kind() === "manual") await createManualCollection(name(), source, owner, current);
      else await createSavedCollection(name(), expression(), current, source, freeze(), owner);
      if (current()) props.onClose();
    } catch (failure) {
      if (current())
        setError(failure instanceof Error ? failure.message : t("Enregistrement impossible."));
    } finally {
      if (current()) props.onBusy(false);
    }
  }
  return (
    <ClassicCollectionForm
      name={name()}
      kind={kind()}
      expression={expression()}
      freeze={freeze()}
      busy={props.busy}
      error={error()}
      onName={setName}
      onKind={setKind}
      onExpression={setExpression}
      onFreeze={setFreeze}
      onSave={() => void save()}
      onCancel={props.onClose}
    />
  );
}

function CollectionWorkshopSession(props: {
  held: WorkshopOwner;
  onNavigate: (hash: string) => void;
}) {
  const library = useLibrary();
  const { source, owner, policy } = props.held;
  const [idea, setIdea] = createSignal<WorkshopIdea>("unplayed");
  const [genre, setGenre] = createSignal("");
  const [decade, setDecade] = createSignal("");
  const [target, setTarget] = createSignal(10);
  const [kept, setKept] = createSignal(new Map<string, CatalogTrack>());
  const [drawing, setDrawing] = createSignal(false);
  const [retryingCatalogue, setRetryingCatalogue] = createSignal(false);
  const [drawError, setDrawError] = createSignal<Error>();
  const [drawStatus, setDrawStatus] = createSignal("");
  const [selectionError, setSelectionError] = createSignal("");
  const [exhaustedSelection, setExhaustedSelection] =
    createSignal<ReadonlyMap<string, CatalogTrack>>();
  const [saving, setSaving] = createSignal(false);
  const [saveError, setSaveError] = createSignal("");
  const [savedHref, setSavedHref] = createSignal("");
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  const current = () =>
    alive &&
    source === library.source() &&
    owner === library.session() &&
    policy === library.parental.viewScope(source);

  const snapshot = () => library.publicSnapshot(source);
  const publication = createMemo(() => {
    const held = snapshot();
    return JSON.stringify([held?.scannedAt, held?.catalogueOnDemand?.revision]);
  });
  let genresNeedSync = false;
  const genres = createDiagnosticRead(
    () => {
      const held = snapshot();
      return held?.catalogueOnDemand ? { snapshot: held, publication: publication() } : false;
    },
    async (held, admission) => {
      genresNeedSync = false;
      const admitted = () => current() && admission.current();
      try {
        return await readTrackGenreFacets(source, owner, held.snapshot, admitted);
      } catch (failure) {
        if (admitted()) genresNeedSync = failure instanceof CatalogueFacetPublicationChanged;
        throw failure;
      }
    },
    { retainWithin: (held) => held.publication, retainOnError: true },
  );
  const genreNames = createMemo(() =>
    [
      ...new Set(
        (genres.current() ?? snapshot()?.albums.flatMap((album) => album.tags) ?? []).filter(
          (name): name is string => !!name,
        ),
      ),
    ].sort((a, b) => a.localeCompare(b)),
  );
  const lastDecade = Math.floor(new Date().getFullYear() / 10) * 10;
  const decades = Array.from({ length: (lastDecade - 1880) / 10 + 1 }, (_, index) =>
    String(lastDecade - index * 10),
  );

  const searchWindow = createMemo(() => ({
    idea: idea(),
    genre: genre(),
    decade: decade(),
    publication: publication(),
  }));
  type Preview = {
    window: ReturnType<typeof searchWindow>;
    expression: string;
    page: NonNullable<Awaited<ReturnType<typeof readWorkshopPage>>>;
  };
  let lastPreview: Preview | undefined;
  let mismatchedScan: number | undefined;
  const suggestions = createDiagnosticRead(
    () => ({ window: searchWindow(), snapshot: snapshot() }),
    async (held, admission) => {
      mismatchedScan = undefined;
      const { idea, genre, decade } = held.window;
      const expression = workshopExpression(idea, genre, decade);
      const page = await readWorkshopPage(
        source,
        owner,
        expression,
        0,
        () => current() && admission.current(),
      );
      if (!page || !current() || !admission.current()) return;
      if (held.snapshot && page.scannedAt !== held.snapshot.scannedAt) {
        mismatchedScan = page.scannedAt;
        throw Error(t("Le catalogue a changé ; resynchronisez la bibliothèque."));
      }
      // Check private matches again while keeping an unchanged draw and its pagination.
      if (lastPreview?.window === held.window && sameWorkshopPage(lastPreview.page, page))
        return lastPreview;
      lastPreview = { window: held.window, expression, page };
      return lastPreview;
    },
    { retainWithin: (held) => held.window },
  );
  const previewSnapshot = createMemo(suggestions.current);
  const [draft, setDraft] = createSignal<string[]>();
  const [gallery, setGallery] = createSignal<{
    preview: Preview;
    offset: number;
    tracks: CatalogTrack[];
  }>();
  const displayed = () =>
    gallery()?.preview === previewSnapshot() ? (gallery()?.tracks ?? []) : [];
  createEffect(
    on(previewSnapshot, (preview) => {
      setDrawing(false);
      setDrawError(undefined);
      setDrawStatus("");
      setExhaustedSelection(undefined);
      if (preview) {
        setGallery({
          preview,
          offset: 0,
          tracks: workshopDraw(preview.page.items, [], kept()),
        });
      }
    }),
  );
  const canRedraw = () => {
    const preview = previewSnapshot();
    if (!preview) return false;
    const selection = kept();
    const shown = displayed();
    if (shown.some((track) => selection.has(track.reference))) return true;
    if (exhaustedSelection() === selection) return false;
    const visible = new Set(shown.map((track) => track.reference));
    return (
      preview.page.total > workshopPageSize ||
      preview.page.items.some(
        (track) => !visible.has(track.reference) && !selection.has(track.reference),
      )
    );
  };

  async function redraw() {
    if (!current() || drawing() || retryingCatalogue()) return;
    if (drawError() instanceof WorkshopCatalogueChanged) {
      await retry();
      return;
    }
    const preview = previewSnapshot();
    const displayedGallery = gallery();
    if (!preview || !displayedGallery || !canRedraw()) return;
    const admitted = () => current() && previewSnapshot() === preview;
    const selection = kept();
    const previous = displayedGallery.tracks;
    setDrawing(true);
    setDrawError(undefined);
    try {
      const next = await nextWorkshopPage(
        preview.page,
        displayedGallery.offset,
        previous,
        kept,
        (offset) => readWorkshopPage(source, owner, preview.expression, offset, admitted),
        admitted,
      );
      if (!admitted() || next === undefined) return;
      const tracks = workshopDraw(next?.candidates ?? [], previous, kept());
      setGallery({
        preview,
        offset: next?.offset ?? displayedGallery.offset,
        tracks,
      });
      if (!next) {
        setExhaustedSelection(selection);
      } else if (next.complete) {
        const shown = new Set(tracks.map((track) => track.reference));
        if (
          [...previous, ...next.candidates].every(
            (track) => kept().has(track.reference) || shown.has(track.reference),
          )
        )
          setExhaustedSelection(selection);
      }
      if (next === null) {
        setDrawStatus(t("Aucune nouvelle suggestion pour cette envie."));
        return;
      }
      setDrawStatus(t("Pioche renouvelée."));
    } catch (failure) {
      if (admitted()) setDrawError(failure instanceof Error ? failure : Error(String(failure)));
    } finally {
      if (admitted()) setDrawing(false);
    }
  }

  async function refreshCatalogue(onFailure?: (failure: unknown) => void) {
    if (!current() || retryingCatalogue()) return;
    setRetryingCatalogue(true);
    try {
      // A new snapshot restarts both readers reactively.
      await library.sync(source);
    } catch (failure) {
      if (current()) onFailure?.(failure);
    } finally {
      if (current()) setRetryingCatalogue(false);
    }
  }

  function retryGenres() {
    if (!current() || genres.loading() || retryingCatalogue()) return;
    if (genresNeedSync) void refreshCatalogue();
    else void genres.refetch();
  }

  async function retry() {
    if (!current() || retryingCatalogue()) return;
    const failure = drawError();
    const changedAt =
      failure instanceof WorkshopCatalogueChanged ? failure.scannedAt : mismatchedScan;
    const held = snapshot();
    if (changedAt !== undefined && held && held.scannedAt !== changedAt) {
      await refreshCatalogue((error) => {
        if (snapshot() === held) {
          setDrawError(
            new WorkshopCatalogueChanged(
              changedAt,
              error instanceof Error ? error.message : String(error),
            ),
          );
        }
      });
      return;
    }
    setDrawError(undefined);
    if (failure && !(failure instanceof WorkshopCatalogueChanged)) {
      await redraw();
    } else {
      void suggestions.refetch();
    }
  }
  const hasRoomFor = (track: CatalogTrack) =>
    workshopManualRule([...kept().keys(), track.reference], source) !== undefined;
  function toggle(track: CatalogTrack) {
    const selection = new Map(kept());
    setSelectionError("");
    if (selection.delete(track.reference)) {
      setDrawStatus(t("{0} retirée de la sélection.", track.title));
    } else {
      if (selection.size >= target()) return;
      if (!hasRoomFor(track)) {
        const message = t("La sélection est trop longue pour être figée en une fois.");
        setDrawStatus(message);
        setSelectionError(message);
        return;
      }
      selection.set(track.reference, track);
      setDrawStatus(t("{0} gardée.", track.title));
    }
    setKept(selection);
  }

  function moveKept(reference: string, before?: string) {
    const selection = kept();
    const order = [...selection.keys()];
    if (!movesListItem(order, reference, before)) return;
    const next = new Map(
      reorderObjects(order, reference, before).map((id) => [id, selection.get(id)!]),
    );
    batch(() => {
      if (exhaustedSelection() === selection) setExhaustedSelection(next);
      setKept(next);
    });
  }

  async function save(name: string) {
    const references = draft();
    if (!current() || !references?.length || saving() || savedHref()) return;
    const admitted = () => current() && draft() === references;
    setSaving(true);
    setSaveError("");
    try {
      const row = await saveWorkshopCollection(name, references, source, owner, admitted);
      if (!admitted() || !row) return;
      const href = collectionHref(row.id, source);
      if (row.member_count !== references.length) {
        setSavedHref(href);
        setSaveError(t("Collection enregistrée. Certaines pistes ont changé depuis la sélection."));
        return;
      }
      props.onNavigate(href);
    } catch (failure) {
      if (admitted()) setSaveError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (admitted()) setSaving(false);
    }
  }

  return (
    <>
      <CollectionWorkshopView
        idea={idea()}
        onIdea={setIdea}
        genre={genre()}
        onGenre={setGenre}
        genreNames={genreNames()}
        genreError={genres.error()}
        genresBusy={genres.loading() || retryingCatalogue()}
        onRetryGenres={retryGenres}
        decade={decade()}
        onDecade={setDecade}
        decades={decades}
        target={target()}
        onTarget={(size) => setTarget(Math.max(1, Math.min(workshopTrackLimit, size)))}
        displayed={displayed()}
        kept={kept()}
        total={previewSnapshot()?.page.total}
        busy={suggestions.loading() || drawing() || retryingCatalogue()}
        canRedraw={canRedraw()}
        error={suggestions.error() || drawError()?.message || ""}
        selectionError={selectionError()}
        status={drawStatus()}
        onRetry={() => void retry()}
        onRedraw={() => void redraw()}
        onToggle={toggle}
        onMove={moveKept}
        canKeep={hasRoomFor}
        onRandom={() => {
          const track = randomWorkshopTrack(displayed().filter(hasRoomFor), kept());
          if (track) toggle(track);
        }}
        artwork={(track) =>
          track.release ? <CatalogueArtwork reference={track.release} /> : undefined
        }
        canPlay={(track) => library.player.canStart(track.reference)}
        onPlay={(track) => void library.player.startReference(track.reference)}
        onCreate={() => {
          if (!kept().size) return;
          setSavedHref("");
          setSaveError("");
          setDraft([...kept().keys()]);
        }}
      />
      <Show when={draft()} keyed>
        {(held) => (
          <CollectionWorkshopDialog
            source={sourceLabel(source)}
            count={held.length}
            saving={saving()}
            error={saveError()}
            savedHref={savedHref()}
            onSaved={() => props.onNavigate(savedHref())}
            onClose={() => setDraft(undefined)}
            onSave={(name) => void save(name)}
          />
        )}
      </Show>
    </>
  );
}
