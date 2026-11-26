import { RadioQueuePicker } from "./RadioQueuePicker";
import { referenceSource, type SourceId } from "../library/sources";
import type { AccountSession } from "../library/server";
import type { QueueCategory } from "../library/queue-search";
import { createMemo, createSignal, Show, type JSX } from "solid-js";
import { AlarmQueuePicker } from "./AlarmQueuePicker";
import { QueueAddView } from "./QueueAddView";
import { queueSearchArtwork, queueTrackArtwork } from "./CatalogueArtwork";
import { sourceCapabilities } from "../library/album-visibility";
import { useLibrary } from "../library/context";
import { createQueueSearch } from "../library/queue-search-controller";
import { requestAede } from "../platform/desktop";
import type { QueueSearchItem } from "../library/queue-search";
import { t } from "../i18n";
/** Reuse queue search/presentation to select one opaque intent without expanding or starting it. */
export function LibrarySelectionPicker(props: {
  onSelect: (item: QueueSearchItem) => void;
  title?: string;
  footer?: string;
  source?: SourceId;
  owner?: AccountSession;
  categories?: readonly QueueCategory[];
  disabled?: boolean;
  radios?: boolean;
  currentQueue?: true | ((disabled: () => boolean) => JSX.Element);
}) {
  const library = useLibrary(),
    owners = createMemo(() => {
      const session = props.owner ?? library.session();
      const source = props.source ?? library.source();
      return session ? [{ session, source, snapshot: library.publicSnapshot(source) }] : [];
    });
  const [tab, setTab] = createSignal<"catalogue" | "radio" | "queue">("catalogue");
  const cannotPick = () =>
    !!props.disabled || !["user", "admin"].includes(owners()[0]?.session.account.role ?? "");
  const search = createQueueSearch(
    () => ({
      owners: owners(),
      albums: library
        .albums()
        .filter((row) =>
          owners().some(
            (owner) =>
              referenceSource(row.reference) === owner.source &&
              library.sessionFor(row.reference) === owner.session,
          ),
        ),
      artists: library
        .artists()
        .filter((row) =>
          owners().some(
            (owner) =>
              referenceSource(row.reference) === owner.source &&
              library.sessionFor(row.reference) === owner.session,
          ),
        ),
    }),
    (path, query, source, owner) => requestAede(path, query, "GET", null, source, owner),
    sourceCapabilities,
  );
  if (props.categories && !props.categories.includes("all")) {
    search.chooseCategory(props.categories[0] ?? "all");
  }
  return (
    <QueueAddView
      onRadios={props.radios ? () => setTab("radio") : undefined}
      radiosSelected={tab() === "radio"}
      {...(props.currentQueue
        ? {
            extraCategory: {
              label: t("Liste de lecture"),
              selected: tab() === "queue",
              onSelect: () => setTab("queue"),
              content: (
                <Show when={tab() === "queue"}>
                  {typeof props.currentQueue === "function" ? (
                    props.currentQueue(cannotPick)
                  ) : (
                    <AlarmQueuePicker
                      queue={library.player.queue()}
                      artwork={queueTrackArtwork}
                      source={props.source ?? library.source()}
                      disabled={cannotPick()}
                      onSelect={props.onSelect}
                    />
                  )}
                </Show>
              ),
            },
          }
        : {})}
      radioContent={
        <Show when={tab() === "radio"}>
          <RadioQueuePicker
            embedded
            owner={owners()[0]}
            disabled={!!props.disabled || !owners().length}
            onAppend={async (station) => {
              const owner = owners()[0];
              if (!owner || props.disabled) return 0;
              props.onSelect({
                key: station.uuid,
                title: station.name,
                source: owner.source,
                detail: "",
                radio: station,
              });
              return 1;
            }}
          />
        </Show>
      }
      title={props.title ?? t("Choisir la musique du réveil")}
      footer={props.footer ?? t("La sélection sera relue dans Aède à l’heure du réveil.")}
      {...(props.categories ? { categories: props.categories } : {})}
      actionLabel={(row) => t("Choisir {0}", row.title)}
      identity={owners()}
      category={search.category()}
      query={search.query()}
      rows={search.read.current()?.items ?? []}
      loading={search.waiting() || search.read.loading()}
      readPending={search.read.pending()}
      pending=""
      added=""
      error={search.read.error() || search.read.current()?.errors.join("\n") || ""}
      more={search.read.current()?.more ?? false}
      offset={search.offset()}
      origins={false}
      artwork={queueSearchArtwork}
      disabled={() => (cannotPick() ? t("Lecture indisponible.") : "")}
      onQuery={search.setQuery}
      onSearch={search.submit}
      onCategory={(category) => {
        setTab("catalogue");
        search.chooseCategory(category);
      }}
      onOffset={search.setOffset}
      onAdd={(row) => {
        if (!search.waiting() && search.read.current()?.items.includes(row)) props.onSelect(row);
      }}
      onRefresh={() => void search.read.refetch()}
      onCancel={search.read.cancel}
    />
  );
}
