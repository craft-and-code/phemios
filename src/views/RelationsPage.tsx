import { createEffect, createMemo, createSignal, on, Show } from "solid-js";
import { t } from "../i18n";
import { useViewSession } from "../navigation/ViewSession";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import {
  isRelationReference,
  parseRelationBrowser,
  relationsLink,
  type RelationTarget,
} from "../library/relation-browser";
import { createRelationSearch } from "../library/relation-search";
import { referenceSource } from "../library/sources";
import { requestAede } from "../platform/desktop";
import { Feedback } from "../components/Feedback";
import { PageLoader } from "../components/PageLoader";
import { RelationExplorerView } from "../components/RelationExplorerView";
import { RelationStart } from "../components/RelationStart";
import { RelationAnnotations } from "../components/RelationAnnotations";
import { RelationAnnotationIndex } from "../components/RelationAnnotationIndex";

export function RelationsPage(props: {
  reference?: string | undefined;
  onNavigate: (hash: string) => void;
}) {
  const library = useLibrary();
  const session = useViewSession();
  const [mode, setMode] = session.control("relationsMode");
  const search = createRelationSearch(
    () =>
      (["local", "server"] as const).flatMap((source) => {
        const session = source === "local" ? library.localSession() : library.serverSession();
        return !props.reference && session && library.parental.available(source)
          ? [{ source, session }]
          : [];
      }),
    (path, query, source, owner) => requestAede(path, query, "GET", null, source, owner),
  );
  const [trail, setTrail] = createSignal<RelationTarget[]>([]);
  const policy = library.parental.viewScope;
  const scope = createMemo(() => {
    const ref = props.reference;
    const source = ref ? referenceSource(ref) : undefined;
    const owner = ref ? library.sessionFor(ref) : undefined;
    const visibility = policy();
    return ref && owner && source && library.parental.available(source)
      ? { ref, source, owner, visibility }
      : false;
  });
  const read = createDiagnosticRead(scope, async ({ ref, source, owner }, admission) => {
    const status = await requestAede<{ capabilities?: string[] }>(
      "/api/v1/status",
      {},
      "GET",
      null,
      source,
      owner,
    );
    if (!admission.current()) return undefined;
    if (!status.capabilities?.includes("music_relations_v1"))
      throw Error(t("Mettez à jour puis redémarrez Aède pour explorer les relations."));
    const entity = parseRelationBrowser(
      await requestAede("/api/v1/relations", { ref }, "GET", null, source, owner),
      ref,
    );
    return {
      ...entity,
      annotationsAvailable: status.capabilities.includes("relation_annotations_v1"),
    };
  });
  createEffect(on(policy, () => setTrail([]), { defer: true }));
  createEffect(() => {
    if (!props.reference) setTrail([]);
  });
  createEffect(() => {
    const node = read.current();
    if (!node) return;
    setTrail((previous) => {
      const index = previous.findIndex((entry) => entry.reference === node.reference);
      return index >= 0
        ? previous.slice(0, index + 1)
        : [...previous.slice(-5), { reference: node.reference, title: node.title }];
    });
  });
  const availableArtists = createMemo(() =>
    library
      .artists()
      .filter(
        (artist) =>
          isRelationReference(artist.reference) &&
          library.parental.available(referenceSource(artist.reference)),
      )
      .slice(0, 8),
  );
  return (
    <section class="page result-page relations-page">
      <Show when={!props.reference}>
        <RelationStart
          query={search.query()}
          onInput={search.setQuery}
          onSearch={search.submit}
          results={search.results()}
          loading={search.loading()}
          error={search.error()}
          truncated={search.truncated()}
          points={availableArtists().map((artist) => ({
            href: relationsLink(artist.reference),
            label: artist.name,
          }))}
        />
        <Show when={!search.query().trim()}>
          <RelationAnnotationIndex />
        </Show>
      </Show>
      <Show when={props.reference && !scope()}>
        <p class="notice">{t("Connectez Aède pour consulter cette fiche.")}</p>
      </Show>
      <Show when={read.loading()}>
        <PageLoader result />
      </Show>
      <Feedback error persistent message={read.error()} />
      <Show when={read.current()}>
        {(entity) => (
          <RelationExplorerView
            entity={entity()}
            trail={trail()}
            annotations={
              <Show
                when={entity().annotationsAvailable && entity().reference}
                keyed
                fallback={
                  <details class="catalogue-relation relation-annotations">
                    <summary>{t("Notes et étiquettes des liens")}</summary>
                    <p>{t("Mettez à jour puis redémarrez Aède pour annoter les liens.")}</p>
                  </details>
                }
              >
                {(reference) => <RelationAnnotations reference={reference} />}
              </Show>
            }
            mode={mode()}
            onMode={setMode}
            onSelect={(reference) => {
              props.onNavigate(relationsLink(reference));
            }}
          />
        )}
      </Show>
    </section>
  );
}
