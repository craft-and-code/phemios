import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { annotationScope } from "../library/annotation-scope";
import { annotationWriter } from "../library/annotation-writes";
import { referenceSource } from "../library/sources";
import { requestAede } from "../platform/desktop";
import { Feedback } from "./Feedback";
import { AlbumTrackCheckbox } from "./AlbumTrackCheckbox";
/** Only the current account can change this reversible omission; audio files stay untouched. */
export function AlbumTrackVisibility(props: {
  reference: string;
  supported: boolean;
  title?: string;
}) {
  const library = useLibrary();
  const scope = annotationScope(
    () => props.reference,
    () => library.sessionFor(props.reference),
  );
  const [pending, setPending] = createSignal(false),
    [error, setError] = createSignal("");
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  createEffect(() => {
    scope();
    setPending(false);
    setError("");
  });
  const hidden = () => library.annotations[props.reference]?.album_hidden === true;
  const writer = createMemo(() => {
    const held = scope(),
      owner = held.session;
    const current = () =>
      !disposed && scope() === held && !!owner && library.sessionFor(held.reference) === owner;
    return annotationWriter({
      reference: held.reference,
      active: current,
      request: (patch) =>
        requestAede(
          "/api/me/v1/annotation",
          { ref: held.reference },
          "PUT",
          patch,
          referenceSource(held.reference),
          owner,
        ),
      publish: (saved) => library.updateAnnotation(held.reference, saved),
      pending: (count) => {
        if (current()) setPending(count > 0);
      },
    });
  });
  async function toggle() {
    const held = scope();
    if (pending() || !props.supported || !held.session || held.session.account.role === "auditor")
      return;
    setError("");
    try {
      await writer().write({ album_hidden: !hidden() });
    } catch (failure) {
      if (!disposed && scope() === held)
        setError(failure instanceof Error ? failure.message : String(failure));
    }
  }
  return (
    <>
      <Show when={props.supported}>
        <AlbumTrackCheckbox
          title={props.title}
          hidden={hidden()}
          disabled={pending() || scope().session?.account.role === "auditor"}
          onToggle={() => void toggle()}
        />
      </Show>
      <Feedback error persistent message={error()} />
    </>
  );
}
