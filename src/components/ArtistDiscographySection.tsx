import { Show, type JSX } from "solid-js";
import { AlbumCount } from "./AlbumCount";
import { t } from "../i18n";

/** Mount discography content only with owned editions; independent navigation stays reachable. */
export function ArtistDiscographySection(props: {
  hasEditions: boolean;
  count: number;
  missingCount: number;
  canHide: boolean;
  busy: boolean;
  onHide: () => void;
  filters?: JSX.Element;
  pagination?: JSX.Element;
  children: JSX.Element;
}) {
  return (
    <Show
      when={props.hasEditions}
      fallback={
        <>
          {props.filters}
          {props.pagination}
        </>
      }
    >
      <div class="section-heading">
        <h2>{t("Discographie")}</h2>
        <div class="artist-discography-actions">
          <Show when={props.missingCount > 3 && props.canHide}>
            <button
              type="button"
              class="metadata-link"
              disabled={props.busy}
              aria-busy={props.busy}
              onClick={props.onHide}
            >
              {t("Masquer toutes les suggestions")}
            </button>
          </Show>
          <span role="status">
            <AlbumCount value={props.count} /> {t("dans la sélection")}
          </span>
        </div>
      </div>
      {props.filters}
      {props.children}
      {props.pagination}
    </Show>
  );
}
