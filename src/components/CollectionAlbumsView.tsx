import { createMemo, createSignal, Show, type JSX } from "solid-js";
import type { Album } from "../library/types";
import { createCoverPosition, type CoverPosition } from "../visualizer/cover-position";
import { CollectionBrowseHeader } from "./CollectionBrowseHeader";
import { StickyHeader } from "./StickyHeader";
import { Feedback } from "./Feedback";
import { EmptyState } from "./EmptyState";
import { PageLoader } from "./PageLoader";
import { t } from "../i18n";
/** The complete collection presentation owns both its controls and the geometry they select. */
export function CollectionAlbumsView(props: {
  extra?: JSX.Element;
  hasExtra?: boolean;
  name: string;
  albums: readonly Album[] | undefined;
  loading: boolean;
  error: string;
  compact: boolean;
  onBack?: () => void;
  grid: (rows: readonly Album[], compact: boolean) => JSX.Element;
  flow: (rows: readonly Album[], position: CoverPosition, reverse: boolean) => JSX.Element;
}) {
  const [presentation, setPresentation] = createSignal<"grid" | "list" | "cover-flow">(
      props.compact ? "list" : "grid",
    ),
    [reverse, setReverse] = createSignal(false);
  const position = createCoverPosition();
  const rows = createMemo(() =>
    [...(props.albums ?? [])].sort((a, b) => a.title.localeCompare(b.title) * (reverse() ? -1 : 1)),
  );
  return (
    <section
      class="collection-album-results"
      data-cover-flow={presentation() === "cover-flow"}
      classList={{ "density-compact": presentation() === "list" }}
    >
      <StickyHeader>
        <CollectionBrowseHeader
          name={props.name}
          count={props.albums ? rows().length : undefined}
          presentation={presentation()}
          reverse={reverse()}
          onBack={() => props.onBack?.()}
          onReverse={() => setReverse(!reverse())}
          onPresentation={setPresentation}
        />
      </StickyHeader>
      <div class="collection-album-content">
        <Show
          when={props.loading && !props.albums}
          fallback={
            <>
              <Feedback error persistent message={props.error} />
              <Show when={props.albums}>
                <Show
                  when={rows().length}
                  fallback={
                    <Show when={!props.hasExtra}>
                      <EmptyState icon="library">
                        {t("Aucun album dans cette sélection.")}
                      </EmptyState>
                    </Show>
                  }
                >
                  <Show
                    when={presentation() === "cover-flow"}
                    fallback={props.grid(rows(), presentation() === "list")}
                  >
                    {props.flow(rows(), position, reverse())}
                  </Show>
                </Show>
              </Show>
            </>
          }
        >
          <PageLoader inline />
        </Show>
        {props.extra}
      </div>
    </section>
  );
}
