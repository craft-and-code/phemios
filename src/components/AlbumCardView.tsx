import { releaseCategoryDetail, type ReleaseCategory } from "../library/release-types";
import { albumDiscLabel } from "../library/album-format";
import { Show, type JSX } from "solid-js";
/** Shared catalog markup keeps cover actions beside, never inside, the navigation link. */
export function AlbumCardView(props: {
  href: string;
  reference?: string | undefined;
  title: string;
  heading?: JSX.Element;
  details?: JSX.Element;
  year: string | number;
  discCount?: number | undefined;
  releaseCategory?: ReleaseCategory | undefined;
  audioFormat?: string | undefined;
  artwork: JSX.Element;
  source?: JSX.Element;
  rating?: JSX.Element;
  actions: JSX.Element;
}) {
  return (
    <article class="album-card" data-album-reference={props.reference}>
      <Show when={props.heading}>
        <div class="album-card-heading">{props.heading}</div>
      </Show>
      <div class="album-cover">
        <a class="album-art-link" href={props.href}>
          {props.artwork}
        </a>
        {props.actions}
      </div>
      <a class="album-title-link" href={props.href}>
        <span class="album-title-line">
          <strong title={props.title}>{props.title}</strong>
          {props.source}
        </span>
        {props.rating}
        <small class="album-year">
          {props.year}
          <Show when={albumDiscLabel(props.discCount)}>
            {(label) => (
              <>
                {" "}
                · <span class="album-disc-count">{label()}</span>
              </>
            )}
          </Show>
          <Show when={releaseCategoryDetail(props.releaseCategory)}>
            {(label) => (
              <>
                {" · "}
                <span class="album-release-type">{label()}</span>
              </>
            )}
          </Show>
        </small>
        <Show when={props.audioFormat}>
          {(format) => (
            <small class="album-audio-format" title={format()}>
              {format()}
            </small>
          )}
        </Show>
      </a>
      {props.details}
    </article>
  );
}
