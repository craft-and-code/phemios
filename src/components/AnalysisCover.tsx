import { Show, type JSX } from "solid-js";
import { Icon } from "./Icon";

/** An analysis row can show an cached or requested cover independently of the album page. */
export function AnalysisCover(props: {
  reference: string;
  title: string;
  image?: string | undefined;
  artwork?: JSX.Element;
}) {
  return (
    <a
      class="coverage-cover"
      href={`#/album/${encodeURIComponent(props.reference)}`}
      aria-label={props.title}
    >
      {props.artwork ?? (
        <div class="artwork real-art">
          <Show
            when={props.image}
            fallback={
              <span class="cover-fallback">
                <Icon name="disc" />
              </span>
            }
          >
            {(image) => <img src={image()} alt="" decoding="async" />}
          </Show>
        </div>
      )}
    </a>
  );
}
