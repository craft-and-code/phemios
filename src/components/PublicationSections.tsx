import { For, Show, type JSX } from "solid-js";
import type { Album } from "../library/types";
import type { MissingAlbum } from "../library/missing";
import {
  releaseCategories,
  releaseCategoryLabel,
  type ReleaseCategory,
} from "../library/release-types";
import { t } from "../i18n";
/** Group only Aède's existing categories; missing claims keep their own separate scope. */
export function PublicationSections(props: {
  grouped: boolean;
  albums: readonly Album[];
  totals?: Partial<Record<ReleaseCategory, number>> | undefined;
  missing?: readonly MissingAlbum[];
  children: (albums: readonly Album[], missing: readonly MissingAlbum[]) => JSX.Element;
}) {
  const groups = () =>
    releaseCategories
      .map((category) => ({
        category,
        albums: props.albums.filter((album) => (album.releaseCategory ?? "unknown") === category),
      }))
      .filter((group) => group.albums.length);
  return (
    <Show when={props.grouped} fallback={props.children(props.albums, props.missing ?? [])}>
      <For each={groups()}>
        {(group) => (
          <section class="publication-section" aria-label={releaseCategoryLabel(group.category)}>
            <h3>
              {releaseCategoryLabel(group.category)}{" "}
              <small class="muted">{props.totals?.[group.category] ?? group.albums.length}</small>
            </h3>
            {props.children(group.albums, [])}
          </section>
        )}
      </For>
      <Show when={props.missing?.length}>
        <section class="publication-section" aria-label={t("Albums manquants")}>
          <h3>{t("Albums manquants")}</h3>
          {props.children([], props.missing ?? [])}
        </section>
      </Show>
    </Show>
  );
}
