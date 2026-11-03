import { createMemo } from "solid-js";
import { QueueAddView } from "./QueueAddView";
import { useLibrary } from "../library/context";
import { createQueueSearch } from "../library/queue-search-controller";
import { requestAede } from "../platform/desktop";
import type { QueueSearchItem } from "../library/queue-search";
import { t } from "../i18n";
/** Reuse queue search/presentation to select one opaque intent without expanding or starting it. */
export function LibrarySelectionPicker(props: { onSelect: (item: QueueSearchItem) => void }) {
  const library = useLibrary(),
    owners = createMemo(() => {
      const session = library.session();
      return session ? [{ session, source: library.source() }] : [];
    });
  const search = createQueueSearch(
    () => ({
      owners: owners(),
      albums: library
        .albums()
        .filter((row) =>
          owners().some((owner) => library.sessionFor(row.reference) === owner.session),
        ),
      artists: library.artists(),
    }),
    (path, query, source, owner) => requestAede(path, query, "GET", null, source, owner),
  );
  search.chooseCategory("all");
  return (
    <QueueAddView
      title={t("Choisir la musique du réveil")}
      footer={t("La sélection sera relue dans Aède à l’heure du réveil.")}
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
        ["user", "admin"].includes(library.session()?.account.role ?? "")
          ? ""
          : t("Lecture indisponible.")
      }
      onQuery={search.setQuery}
      onSearch={search.submit}
      onCategory={search.chooseCategory}
      onOffset={search.setOffset}
      onAdd={(row) => {
        if (!search.waiting() && search.read.current()?.items.includes(row)) props.onSelect(row);
      }}
      onRefresh={() => void search.read.refetch()}
      onCancel={search.read.cancel}
    />
  );
}
