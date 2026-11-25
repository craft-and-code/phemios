import { Show, type JSX } from "solid-js";
import { musicEntityLink } from "../library/music-entity";
/** Preserve engine identities; older audit responses keep plain artist text. */
export function CreditAuditIdentity(props: {
  reference: string;
  title: string;
  artist: string | null;
  artistReference: string | null | undefined;
  children: JSX.Element;
}) {
  return (
    <div class="credit-audit-row">
      <div>
        <h2>
          <a href={musicEntityLink(props.reference)}>{props.title}</a>
        </h2>
        <Show when={props.artist}>
          <p>
            <Show when={props.artistReference} fallback={props.artist}>
              {(reference) => (
                <a class="metadata-link" href={`#/artist/${encodeURIComponent(reference())}`}>
                  {props.artist}
                </a>
              )}
            </Show>
          </p>
        </Show>
      </div>
      <div>{props.children}</div>
    </div>
  );
}
