import { createEffect, createSignal, on } from "solid-js";
import { useLibrary } from "../library/context";
import { createQueueSearch } from "../library/queue-search-controller";
import { sourceCapabilities } from "../library/album-visibility";
import { requestAede } from "../platform/desktop";
import { engineReference, referenceSource, type SourceId } from "../library/sources";
import {
  changeParentalContent,
  parentalContent,
  parentalContentLabel,
} from "../library/parental-content";
import type { ParentalPolicy } from "../library/parental-controls";
import type { QueueCategory, QueueSearchItem } from "../library/queue-search";
import { ParentalContentSelection } from "./ParentalContentSelection";
import { QueueAddView } from "./QueueAddView";
import { queueSearchArtwork } from "./CatalogueArtwork";
import { t } from "../i18n";
/** Searches only the administrator's selected catalogue; nothing is appended or played. */
export function ParentalContentPicker(props: {
  identity: unknown;
  source: SourceId;
  policy: ParentalPolicy;
  disabled: boolean;
  onChange: (policy: ParentalPolicy) => void;
}) {
  const library = useLibrary(),
    [labels, setLabels] = createSignal<ReadonlyMap<string, string>>(new Map());
  const categories = (): Exclude<QueueCategory, "all">[] =>
    props.policy.blocked_tracks === undefined
      ? ["albums", "artists"]
      : ["tracks", "albums", "artists"];
  const search = createQueueSearch(
    () => {
      const source = props.source,
        session = source === "local" ? library.localSession() : library.serverSession();
      return {
        owners: session ? [{ source, session, snapshot: library.publicSnapshot(source) }] : [],
        albums: library.albums(),
        artists: library.artists(),
        categories: categories(),
      };
    },
    (path, query, source, owner) => requestAede(path, query, "GET", null, source, owner),
    sourceCapabilities,
  );
  createEffect(
    on(
      () => props.identity,
      () => {
        setLabels(new Map());
        search.setQuery("");
        search.chooseCategory("all");
      },
    ),
  );
  const raw = (row: QueueSearchItem) =>
    row.reference && engineReference(row.reference, props.source);
  const reason = (row: QueueSearchItem) =>
    props.disabled
      ? t("Modification indisponible.")
      : !row.reference || referenceSource(row.reference) !== props.source
        ? t("Élément indisponible.")
        : parentalContent(props.policy).includes(raw(row)!)
          ? t("Déjà masqué")
          : "";
  const label = (ref: string) =>
    labels().get(ref) ??
    parentalContentLabel(ref, props.source, library.artists(), library.albums());
  return (
    <ParentalContentSelection
      policy={props.policy}
      disabled={props.disabled}
      label={label}
      onChange={props.onChange}
    >
      <QueueAddView
        identity={props.identity}
        title={t("Ajouter des éléments à masquer")}
        footer={t("Les éléments sélectionnés sont masqués pour ce compte après enregistrement.")}
        categories={["all", ...categories()]}
        category={search.category()}
        query={search.query()}
        rows={search.read.current()?.items ?? []}
        loading={search.read.loading() || search.waiting()}
        readPending={search.read.pending()}
        pending=""
        added=""
        error={search.read.error() || search.read.current()?.errors.join("\n") || ""}
        more={search.read.current()?.more ?? false}
        offset={search.offset()}
        origins={false}
        artwork={queueSearchArtwork}
        disabled={reason}
        actionLabel={(row) => t("Masquer {0}", row.title)}
        onQuery={search.setQuery}
        onSearch={search.submit}
        onCategory={search.chooseCategory}
        onOffset={search.setOffset}
        onRefresh={search.read.refetch}
        onCancel={search.read.cancel}
        onAdd={(row) => {
          if (reason(row) || !search.read.current()?.items.includes(row)) return;
          const ref = raw(row);
          if (!ref) return;
          setLabels(new Map([...labels(), [ref, row.title]]));
          props.onChange(changeParentalContent(props.policy, ref, true));
        }}
      />
    </ParentalContentSelection>
  );
}
