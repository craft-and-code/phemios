import { Show } from "solid-js";
import { useLibrary } from "../library/context";
import { createAlbumTrackVisibility } from "../library/album-track-visibility-controller";
import { referenceSource } from "../library/sources";
import { requestAede } from "../platform/desktop";
import { Feedback } from "./Feedback";
import { AlbumTrackCheckbox } from "./AlbumTrackCheckbox";
/** Only the current account can change this reversible omission; audio files stay untouched. */
export function AlbumTrackVisibility(props: {
  reference: string;
  supported: boolean;
  title?: string;
  /** A canonical query result can supply the state even before the annotation cache is loaded. */
  hidden?: boolean;
  onChanged?: () => void;
}) {
  const library = useLibrary();
  const state = createAlbumTrackVisibility({
    reference: () => props.reference,
    session: () => library.sessionFor(props.reference),
    annotation: () => library.annotations[props.reference],
    supported: () => props.supported,
    hidden: () => props.hidden,
    request: (reference, owner, patch) =>
      requestAede(
        "/api/me/v1/annotation",
        { ref: reference },
        "PUT",
        patch,
        referenceSource(reference),
        owner,
      ),
    publish: library.updateAnnotation,
    changed: () => props.onChanged?.(),
  });
  return (
    <>
      <Show when={props.supported}>
        <AlbumTrackCheckbox
          title={props.title}
          hidden={state.hidden()}
          disabled={state.disabled()}
          onToggle={() => void state.toggle()}
        />
      </Show>
      <Feedback error persistent message={state.error()} />
    </>
  );
}
