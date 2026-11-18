import { createMemo, Show, type JSX } from "solid-js";
import {
  createCardLayoutRetention,
  type CatalogPresentation,
} from "../navigation/catalog-presentation";
import { compareAlbumTitles } from "../library/filtering";
import type { Album } from "../library/types";
import type { CoverPosition } from "../visualizer/cover-position";
import type { CollectionDisplay } from "../navigation/view-session";
import { CollectionBrowseHeader } from "./CollectionBrowseHeader";
import "./SelectionFilterEnd.css";
import { Feedback } from "./Feedback";
import { EmptyState } from "./EmptyState";
import { PageLoader } from "./PageLoader";
import { t } from "../i18n";
/** The complete collection presentation owns both its controls and the geometry they select. */
export function CollectionAlbumsView(props: {
  extra?: JSX.Element;
  sizing?: JSX.Element;
  hasExtra?: boolean;
  name: string;
  albums: readonly Album[] | undefined;
  loading: boolean;
  error: string;
  display: CollectionDisplay;
  onBack?: () => void;
  grid: (rows: readonly Album[], compact: boolean) => JSX.Element;
  flow: (rows: readonly Album[], position: CoverPosition, reverse: boolean) => JSX.Element;
}) {
  const { presentation, setPresentation, reverse, setReverse, position } = props.display;
  const waiting = () => props.loading && !props.albums?.length && !props.hasExtra;
  let content: HTMLDivElement | undefined;
  const changeLayout = createCardLayoutRetention(() => content, "[data-album-reference]");
  const changePresentation = (value: CatalogPresentation) => {
    if (presentation() === value) return;
    changeLayout(
      () => setPresentation(value),
      presentation() === "cover-flow" ? position.current() : undefined,
      value === "cover-flow" ? (reference) => position.select(reference, reverse()) : undefined,
    );
  };
  const rows = createMemo(() =>
    [...(props.albums ?? [])].sort(
      (a, b) => compareAlbumTitles(a.title, b.title) * (reverse() ? -1 : 1),
    ),
  );
  return (
    <section
      class="collection-album-results"
      data-cover-flow={presentation() === "cover-flow"}
      data-loading={waiting()}
      classList={{ "density-compact": presentation() === "list" }}
    >
      <div
        class="sticky-header page-sticky-header collection-browse-controls"
        data-separator={props.sizing ? "hidden" : undefined}
      >
        <CollectionBrowseHeader
          name={props.name}
          count={!waiting() && props.albums ? rows().length : undefined}
          presentation={presentation()}
          reverse={reverse()}
          onBack={() => props.onBack?.()}
          onReverse={() => setReverse(!reverse())}
          onPresentation={changePresentation}
        />
        <Show when={props.sizing}>
          <div class="catalog-tools selection-filter-tools">{props.sizing}</div>
        </Show>
      </div>
      <div
        class="collection-album-content"
        ref={(element) => {
          content = element;
        }}
      >
        <Show
          when={waiting()}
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
          <PageLoader />
        </Show>
        {props.extra}
      </div>
    </section>
  );
}
