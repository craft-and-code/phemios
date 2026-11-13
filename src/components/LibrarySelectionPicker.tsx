import { RadioQueuePicker } from "./RadioQueuePicker";
import { referenceSource, type SourceId } from "../library/sources";
import type { AccountSession } from "../library/server";
import type { QueueCategory } from "../library/queue-search";
import { createMemo, createSignal, Show } from "solid-js";
import { QueueAddView } from "./QueueAddView";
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
}) {
  const library = useLibrary(),
    owners = createMemo(() => {
      const session = props.owner ?? library.session();
      const source = props.source ?? library.source();
      return session ? [{ session, source, snapshot: library.publicSnapshot(source) }] : [];
    });
  const [radio, setRadio] = createSignal(false);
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
  );
  search.chooseCategory(props.categories?.[0] ?? "all");
  return (
    <QueueAddView
      onRadios={props.radios ? () => setRadio(true) : undefined}
      radiosSelected={radio()}
      radioContent={
        <Show when={radio()}>
          <RadioQueuePicker
            embedded
            scope={owners()}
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
      image={(row) =>
        row.album
          ? library.image(row.album, "cover")
          : row.reference?.startsWith("artist:")
            ? library.image(row.reference, "portrait")
            : undefined
      }
      disabled={() =>
        !props.disabled && ["user", "admin"].includes(owners()[0]?.session.account.role ?? "")
          ? ""
          : t("Lecture indisponible.")
      }
      onQuery={search.setQuery}
      onSearch={search.submit}
      onCategory={(category) => {
        setRadio(false);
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
