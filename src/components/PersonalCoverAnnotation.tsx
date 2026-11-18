import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js";
import { useLibrary } from "../library/context";
import { annotationWriter, type AnnotationPatch } from "../library/annotation-writes";
import { referenceSource } from "../library/sources";
import { requestAede } from "../platform/desktop";
import { t } from "../i18n";
import { PersonalCoverControls } from "./PersonalCoverControls";

/** Use the same captured-account annotation patches as the detail editor. */
export function PersonalCoverAnnotation(props: {
  mode: "ratings" | "favourites";
  title: string;
  reference: string;
  rating?: number | null | undefined;
  favourite?: boolean;
}) {
  const library = useLibrary();
  const [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  const scope = createMemo(() => {
    const ref = props.reference,
      session = library.sessionFor(ref);
    return { ref, session };
  });
  createEffect(
    on(
      scope,
      () => {
        setBusy(false);
        setError("");
      },
      { defer: true },
    ),
  );
  const writable = () => ["user", "admin"].includes(scope().session?.account.role ?? "");
  async function save(patch: AnnotationPatch) {
    const held = scope();
    if (!writable() || busy()) return;
    const current = () => alive && scope() === held;
    setError("");
    setBusy(true);
    const writer = annotationWriter({
      reference: held.ref,
      active: current,
      request: (body) =>
        requestAede(
          "/api/me/v1/annotation",
          { ref: held.ref },
          "PUT",
          body,
          referenceSource(held.ref),
          held.session,
        ),
      publish: (saved) => library.updateAnnotation(held.ref, saved),
      pending: () => {},
    });
    try {
      await writer.write(patch);
    } catch (failure) {
      if (current())
        setError(failure instanceof Error ? failure.message : t("Enregistrement impossible."));
    } finally {
      if (current()) setBusy(false);
    }
  }
  return (
    <PersonalCoverControls
      mode={props.mode}
      title={props.title}
      rating={
        library.annotations[props.reference]
          ? library.annotations[props.reference]!.rating
          : (props.rating ?? null)
      }
      favourite={library.annotations[props.reference]?.loved ?? props.favourite ?? true}
      disabled={!writable() || busy()}
      error={error()}
      onRating={(rating) => void save({ rating })}
      onFavourite={(loved) => save({ loved })}
    />
  );
}
