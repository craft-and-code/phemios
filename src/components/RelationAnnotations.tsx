import { createMemo, createSignal, For, Show } from "solid-js";
import { t } from "../i18n";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { useAnnotationVocabulary } from "../library/annotation-vocabulary";
import { useLibrary } from "../library/context";
import {
  parseRelationAnnotations,
  parseSavedRelationAnnotation,
  relationAnnotationsRoute,
} from "../library/relation-annotations";
import { referenceSource } from "../library/sources";
import { requestAede } from "../platform/desktop";
import { Feedback } from "./Feedback";
import { RelationAnnotationRow } from "./RelationAnnotationRow";
import { Pagination } from "./Pagination";
import { PageLoader } from "./PageLoader";

/** Read annotations only on request, within the current catalogue and account. */
export function RelationAnnotations(props: { reference: string }) {
  const library = useLibrary();
  const vocabulary = useAnnotationVocabulary();
  const [open, setOpen] = createSignal(false),
    [offset, setOffset] = createSignal(0);
  const scope = createMemo(() => {
    const ref = props.reference,
      source = referenceSource(ref),
      owner = library.sessionFor(ref);
    const policy = library.parental.viewScope();
    return open() && owner && library.parental.available(source)
      ? { ref, source, owner, policy, offset: offset() }
      : false;
  });
  const read = createDiagnosticRead(scope, async ({ ref, source, owner, offset }) =>
    parseRelationAnnotations(
      await requestAede(
        relationAnnotationsRoute,
        { ref, offset: String(offset) },
        "GET",
        null,
        source,
        owner,
      ),
      ref,
      offset,
    ),
  );
  return (
    <details
      class="catalogue-relation relation-annotations"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{t("Notes et étiquettes des liens")}</summary>
      <Show when={read.loading()}>
        <PageLoader inline />
      </Show>
      <Feedback error persistent message={read.error()} />
      <Show when={read.current()} keyed>
        {(page) => {
          const held = scope();
          return (
            <>
              <Show when={!page.total}>
                <p class="muted">{t("Aucun lien annotable pour cette fiche.")}</p>
              </Show>
              <For each={page.items}>
                {(edge) => (
                  <RelationAnnotationRow
                    edge={edge}
                    vocabulary={held ? vocabulary(held.source, held.owner) : []}
                    writable={!!held && held.owner.account.role !== "auditor"}
                    save={async (expected, value) => {
                      if (!held || held !== scope()) throw Error(t("Session invalide."));
                      const result = await requestAede(
                        relationAnnotationsRoute,
                        { ref: held.ref, id: edge.id },
                        "PUT",
                        { expected, value },
                        held.source,
                        held.owner,
                      );
                      if (held !== scope()) throw Error(t("Session invalide."));
                      return parseSavedRelationAnnotation(result, edge.id);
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
          );
        }}
      </Show>
    </details>
  );
}
