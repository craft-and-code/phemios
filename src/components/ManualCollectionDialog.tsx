import { CatalogueArtwork } from "./CatalogueArtwork";
import { RadioQueuePicker } from "./RadioQueuePicker";
import { loadRadioLogo } from "../radio/logo-provider";
import type { Station } from "../radio/directory";
import { readLibrarySelection } from "../library/selection-read";
import { queueAdditionSelection } from "../library/playback-selection";
import type { QueueSearchItem } from "../library/queue-search";
import { batch, createSignal, onCleanup, onMount } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { createQueueSearch } from "../library/queue-search-controller";
import {
  collectionMembers,
  editCollectionContent,
  type CollectionSummary,
} from "../library/collection-content";
import { referenceSource, type SourceId } from "../library/sources";
import type { AccountSession } from "../library/server";
import { requestAede } from "../platform/desktop";
import { QueueAddView } from "./QueueAddView";
import { ManualCollectionView } from "./ManualCollectionView";
/** Captured private editor reuses catalogue search; no file, query or membership codec is copied. */
export function ManualCollectionDialog(props: {
  row: CollectionSummary;
  inline?: boolean;
  disabled?: boolean;
  onBusy?: (busy: boolean) => void;
  source: SourceId;
  owner: AccountSession;
  current: () => boolean;
  onChanged: (row: CollectionSummary) => void;
  onClose: () => void;
}) {
  const library = useLibrary();
  let dialog: HTMLDialogElement | undefined,
    alive = true;
  const [radios, setRadios] = createSignal(false);
  const [definition, setDefinition] = createSignal(props.row);
  const [offset, setOffset] = createSignal(0),
    [pending, setPending] = createSignal(""),
    [added, setAdded] = createSignal(""),
    [error, setError] = createSignal("");
  const current = () => alive && props.current();
  const members = createDiagnosticRead(
    () =>
      current() ? { id: props.row.id, offset: offset(), revision: definition().revision } : false,
    (scope) => collectionMembers(scope.id, scope.offset, props.source, props.owner),
  );
  const search = createQueueSearch(
    () => ({
      owners: current()
        ? [
            {
              source: props.source,
              session: props.owner,
              snapshot: library.publicSnapshot(props.source),
            },
          ]
        : [],
      albums: library.albums().filter((r) => referenceSource(r.reference) === props.source),
      artists: library.artists(),
    }),
    (path, query, source, owner) => requestAede(path, query, "GET", null, source, owner),
  );
  onMount(() => {
    if (!props.inline) dialog?.showModal();
  });
  onCleanup(() => {
    alive = false;
    dialog?.close();
  });
  async function change(
    action: "add" | "remove",
    input: string | QueueSearchItem | Station,
    key: string,
  ) {
    const page = members.current();
    if (!current() || props.disabled || pending() || !page || members.loading()) return;
    setPending(key);
    props.onBusy?.(true);
    setError("");
    setAdded("");
    try {
      const station = typeof input !== "string" && "uuid" in input ? input : undefined;
      const value =
        typeof input === "string" || station
          ? undefined
          : await readLibrarySelection(
              input as QueueSearchItem,
              props.owner,
              library.albums(),
              library.trackSources().find((row) => row.source === props.source)?.scannedAt,
              current,
              false,
              false,
            );
      if (!current() || (typeof input !== "string" && !station && value === undefined)) return;
      const references =
        typeof input === "string"
          ? [input]
          : station
            ? []
            : [
                ...new Set(
                  queueAdditionSelection(
                    value,
                    library.albums(),
                    library.artists(),
                    (input as QueueSearchItem).reference,
                  )
                    .filter((row) => !row.radio)
                    .map((row) => row.reference),
                ),
              ];
      const updated = await editCollectionContent(
        { ...definition(), revision: page.revision },
        action,
        references,
        props.source,
        props.owner,
        current,
        station
          ? [station]
          : typeof input !== "string" && value
            ? queueAdditionSelection(
                value,
                library.albums(),
                library.artists(),
                (input as QueueSearchItem).reference,
              ).flatMap((row) => (row.radio ? [row.radio] : []))
            : [],
      );
      if (!current() || !updated) return;
      batch(() => {
        setDefinition(updated);
        setOffset(
          Math.max(0, Math.min(offset(), Math.floor(((updated.member_count ?? 0) - 1) / 50) * 50)),
        );
      });
      if (action === "add") setAdded(key);
      props.onChanged(updated);
    } catch (failure) {
      if (current()) setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (current()) {
        setPending("");
        props.onBusy?.(false);
      }
    }
  }
  const content = () => (
    <ManualCollectionView
      image={(row) => (row.release ? library.image(row.release, "cover") : undefined)}
      musicArtwork={(row) =>
        row.release ? <CatalogueArtwork reference={row.release} /> : undefined
      }
      loadLogo={loadRadioLogo}
      heading={!props.inline}
      name={definition().name}
      members={members.current()?.items ?? []}
      total={members.current()?.total ?? definition().member_count ?? 0}
      offset={offset()}
      busy={!!pending() || !!props.disabled}
      loading={members.loading()}
      error={error() || members.error()}
      onRemove={(row) => void change("remove", row.radio ?? row.reference, row.reference)}
      onOffset={setOffset}
      onRefresh={() => {
        setError("");
        void members.refetch();
      }}
      onClose={props.onClose}
    >
      <QueueAddView
        title={t("Ajouter au contenu")}
        footer={t("Choix manuel de la collection")}
        onRadios={() => setRadios(true)}
        radiosSelected={radios()}
        radioContent={
          <RadioQueuePicker
            embedded
            owner={current() ? { source: props.source, session: props.owner } : undefined}
            disabled={!!props.disabled || !!pending() || members.loading()}
            onAppend={async (station) => {
              await change("add", station, `radio:${station.uuid}`);
              return added() === `radio:${station.uuid}` ? 1 : 0;
            }}
          />
        }
        identity={props.owner}
        category={search.category()}
        query={search.query()}
        rows={search.read.current()?.items ?? []}
        loading={search.waiting() || search.read.loading()}
        readPending={search.read.pending()}
        pending={pending()}
        added={added()}
        error={search.read.error() || search.read.current()?.errors.join("\n") || ""}
        more={search.read.current()?.more ?? false}
        offset={search.offset()}
        origins={false}
        artwork={(row) => {
          const ref =
            row.album ?? (row.reference?.startsWith("artist:") ? row.reference : undefined);
          return ref ? <CatalogueArtwork reference={ref} /> : undefined;
        }}
        image={(row) =>
          row.album
            ? library.image(row.album, "cover")
            : row.reference?.startsWith("artist:")
              ? library.image(row.reference, "portrait")
              : undefined
        }
        disabled={() =>
          props.disabled || pending() || !members.current() || members.loading()
            ? t("Veuillez patienter…")
            : ""
        }
        actionLabel={(row) => t("Ajouter {0} à la collection", row.title)}
        onAdd={(row) => {
          if (
            row.source === props.source &&
            !search.waiting() &&
            search.read.current()?.items.includes(row)
          )
            void change("add", row, row.key);
        }}
        onQuery={search.setQuery}
        onCategory={(value) => {
          setRadios(false);
          search.chooseCategory(value);
        }}
        onSearch={search.submit}
        onOffset={search.setOffset}
        onRefresh={() => void search.read.refetch()}
        onCancel={search.read.cancel}
      />
    </ManualCollectionView>
  );
  return props.inline ? (
    <div class="manual-collection-inline">{content()}</div>
  ) : (
    <dialog
      class="collection-dialog manual-collection-dialog"
      aria-label={t("Modifier la collection")}
      ref={(value) => {
        dialog = value;
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending()) props.onClose();
      }}
    >
      {content()}
    </dialog>
  );
}
