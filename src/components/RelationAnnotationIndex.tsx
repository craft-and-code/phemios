import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { useAnnotationVocabulary } from "../library/annotation-vocabulary";
import {
  parseRelationAnnotationIndex,
  parseSavedRelationAnnotation,
  relationAnnotationsRoute,
} from "../library/relation-annotations";
import type { AccountSession } from "../library/server";
import { sourceLabel, type SourceId } from "../library/sources";
import { requestAede } from "../platform/desktop";
import { Feedback } from "./Feedback";
import { PageLoader } from "./PageLoader";
import { Pagination } from "./Pagination";
import { RelationAnnotationRow } from "./RelationAnnotationRow";
import "./CatalogueRelations.css";
import "./RelationExplorerView.css";

/** A separate page per connected source keeps account notes with their original library. */
export function RelationAnnotationIndex() {
  const library = useLibrary();
  const [open, setOpen] = createSignal(false);
  const [counts, setCounts] = createSignal<Partial<Record<SourceId, number>>>({});
  const sources = createMemo(() =>
    (["local", "server"] as const).filter(
      (source) =>
        library.parental.available(source) &&
        (source === "local" ? library.localSession() : library.serverSession()),
    ),
  );
  return (
    <Show when={sources().length}>
      <details
        class="catalogue-relation relation-annotations"
        hidden={!sources().some((source) => (counts()[source] ?? 0) > 0)}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary>{t("Mes liens annotés")}</summary>
        <For each={sources()}>
          {(source) => (
            <Show
              when={source === "local" ? library.localSession() : library.serverSession()}
              keyed
            >
              {(owner) => (
                <SourceAnnotations
                  source={source}
                  owner={owner}
                  showSource={sources().length > 1}
                  open={open()}
                  onCount={(count) => setCounts((previous) => ({ ...previous, [source]: count }))}
                />
              )}
            </Show>
          )}
        </For>
      </details>
    </Show>
  );
}

function SourceAnnotations(props: {
  source: SourceId;
  owner: AccountSession;
  showSource: boolean;
  open: boolean;
  onCount: (count: number) => void;
}) {
  const library = useLibrary();
  const [offset, setOffset] = createSignal(0);
  const vocabulary = useAnnotationVocabulary();
  const scope = createMemo(() => ({
    source: props.source,
    owner: props.owner,
    offset: offset(),
    policy: library.parental.viewScope(),
  }));
  const read = createDiagnosticRead(scope, async ({ source, owner, offset }, admission) => {
    const status = await requestAede<{ capabilities?: string[] }>(
      "/api/v1/status",
      {},
      "GET",
      null,
      source,
      owner,
    );
    if (!admission.current()) return;
    if (!status.capabilities?.includes("relation_annotation_index_v1"))
      throw Error(t("Mettez à jour puis redémarrez Aède pour lister vos liens annotés."));
    const response = await requestAede(
      relationAnnotationsRoute,
      { offset: String(offset) },
      "GET",
      null,
      source,
      owner,
    );
    return parseRelationAnnotationIndex(response, source, offset);
  });
  createEffect(() => {
    const page = read.current();
    if (!page) return;
    props.onCount(page.total);
    if (page.offset && page.offset >= page.total) setOffset(Math.max(0, page.offset - page.limit));
  });
  onCleanup(() => props.onCount(0));
  return (
    <Show when={props.open && (read.current()?.total || read.loading() || read.error())}>
      <div>
        <Show when={props.showSource}>
          <h3>{sourceLabel(props.source)}</h3>
        </Show>
        <Show when={read.loading()}>
          <PageLoader inline />
        </Show>
        <Feedback error persistent message={read.error()} />
        <Show when={read.current()} keyed>
          {(page) => (
            <>
              <For each={page.items}>
                {(edge) => (
                  <RelationAnnotationRow
                    edge={edge}
                    vocabulary={vocabulary(props.source, props.owner)}
                    writable={props.owner.account.role !== "auditor"}
                    removable
                    save={async (expected, value) => {
                      const held = scope();
                      const query =
                        edge.available === false
                          ? { id: edge.id }
                          : { id: edge.id, ref: edge.from.reference };
                      const result = await requestAede(
                        relationAnnotationsRoute,
                        query,
                        "PUT",
                        { expected, value },
                        held.source,
                        held.owner,
                      );
                      if (held !== scope()) throw Error(t("Session invalide."));
                      const saved = parseSavedRelationAnnotation(result, edge.id);
                      void read.refetch();
                      return saved;
                    }}
                  />
                )}
              </For>
              <Show when={page.total > page.limit || page.offset > 0}>
                <Pagination
                  offset={page.offset}
                  size={page.limit}
                  total={page.total}
                  count={page.items.length}
                  onOffset={setOffset}
                />
              </Show>
            </>
          )}
        </Show>
      </div>
    </Show>
  );
}
