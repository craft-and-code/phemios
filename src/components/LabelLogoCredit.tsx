import { Show } from "solid-js";
import { useLibrary } from "../library/context";
import { discogsLabelLogo } from "../library/discogs-label-logo";

import { DiscogsLogoCredit } from "./DiscogsLogoCredit";

/** Persistent studio artwork has precedence over a temporary Discogs result. */
export function LabelLogoCredit(props: {
  reference: string;
  available?: boolean | undefined;
  source?: string | undefined;
}) {
  const library = useLibrary();
  return (
    <Show
      when={props.source}
      fallback={
        <Show
          when={
            props.available !== true &&
            discogsLabelLogo(props.reference, library.sessionFor(props.reference))
          }
        >
          {(logo) => <DiscogsLogoCredit source={logo().source} />}
        </Show>
      }
    >
      {(source) => <DiscogsLogoCredit source={source()} />}
    </Show>
  );
}
