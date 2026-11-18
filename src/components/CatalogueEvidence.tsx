import { createMemo, createSignal, For, onCleanup, onMount, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { parseProvenance } from "../library/catalogue-evidence";
import { referenceSource } from "../library/sources";
import { requestAede } from "../platform/desktop";
import { SourceObservation } from "./CatalogueEvidenceView";
import { CatalogueDisclosure } from "./CatalogueDisclosure";
export { TrackIdentification } from "./CatalogueEvidenceView";
/** Discover saved claims near the technical footer, without launching an online lookup. */
export function CatalogueProvenance(props: {
  reference: string;
  wrap?: (available: () => boolean, panel: JSX.Element) => JSX.Element;
}) {
  const library = useLibrary();
  const [near, setNear] = createSignal(false);
  let footer: HTMLDivElement | undefined;
  onMount(() => {
    if (!footer) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setNear(true);
        observer.disconnect();
      },
      { rootMargin: "200px" },
    );
    observer.observe(footer);
    onCleanup(() => observer.disconnect());
  });
  const scope = createMemo(() => {
    const ref = props.reference,
      source = referenceSource(ref),
      owner = library.sessionFor(ref);
    return near() && owner && !library.demo && library.parental.available(source)
      ? {
          ref,
          source,
          owner,
          policy: library.parental.viewScope(),
          snapshot: library.publicSnapshot(source),
        }
      : false;
  });
  const read = createDiagnosticRead(scope, async ({ ref, source, owner }) =>
    parseProvenance(
      await requestAede("/api/v1/provenance", { ref }, "GET", null, source, owner),
      ref,
    ),
  );
  const page = () => {
    const value = read.current();
    return value?.records.length ? value : undefined;
  };
  const panel = (
    <Show when={page()} keyed>
      {(page) => {
        const [open, setOpen] = createSignal(false);
        return (
          <CatalogueDisclosure
            class="catalogue-evidence"
            heading={t("Provenance de l’enrichissement")}
            onToggle={(event) => setOpen(event.currentTarget.open)}
          >
            <Show when={open()}>
              <div class="provenance-records">
                <For each={page.records}>{(claim) => <SourceObservation claim={claim} />}</For>
              </div>
              <Show when={page.total > page.records.length}>
                <p>{t("{0} réponses affichées sur {1}", page.records.length, page.total)}</p>
              </Show>
            </Show>
          </CatalogueDisclosure>
        );
      }}
    </Show>
  );
  return (
    <div ref={(element) => (footer = element)}>
      {props.wrap ? props.wrap(() => !!page(), panel) : panel}
    </div>
  );
}
