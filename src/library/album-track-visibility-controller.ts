import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { t } from "../i18n";
import { annotationScope } from "./annotation-scope";
import { annotationWriter, type AnnotationPatch } from "./annotation-writes";
import type { AccountSession, Annotation } from "./server";
/** One omission writer serves album rows and canonical query results, including an unloaded cache. */
export function createAlbumTrackVisibility(options: {
  reference: () => string;
  session: () => AccountSession | undefined;
  annotation: () => Annotation | undefined;
  supported: () => boolean;
  hidden?: () => boolean | undefined;
  request: (reference: string, owner: AccountSession, patch: AnnotationPatch) => Promise<unknown>;
  publish: (reference: string, annotation: Annotation | null) => void;
  changed?: () => void;
}) {
  const scope = annotationScope(options.reference, options.session);
  const [pending, setPending] = createSignal(false),
    [error, setError] = createSignal(""),
    [confirmed, setConfirmed] = createSignal<boolean>();
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  createEffect(() => {
    scope();
    setConfirmed(undefined);
    setPending(false);
    setError("");
  });
  createEffect(() => {
    options.hidden?.();
    setConfirmed(undefined);
  });
  const hidden = () => {
    const provided = options.hidden?.();
    return provided === undefined
      ? options.annotation()?.album_hidden === true
      : (confirmed() ?? provided);
  };
  const writable = () => ["admin", "user"].includes(scope().session?.account.role ?? "");
  const writer = createMemo(() => {
    const held = scope(),
      owner = held.session;
    const current = () => !disposed && scope() === held && !!owner && options.session() === owner;
    return annotationWriter({
      reference: held.reference,
      active: current,
      request: (patch) => {
        if (!owner) throw new Error(t("Connectez-vous pour accéder aux données de votre compte."));
        return options.request(held.reference, owner, patch);
      },
      publish: (saved) => {
        if (options.hidden?.() !== undefined) setConfirmed(saved?.album_hidden === true);
        options.publish(held.reference, saved);
        options.changed?.();
      },
      pending: (count) => {
        if (current()) setPending(count > 0);
      },
    });
  });
  async function toggle() {
    const held = scope();
    if (disposed || pending() || !options.supported() || !writable()) return;
    setError("");
    try {
      await writer().write({ album_hidden: !hidden() });
    } catch (failure) {
      if (!disposed && scope() === held)
        setError(failure instanceof Error ? failure.message : String(failure));
    }
  }
  return { hidden, pending, error, toggle, disabled: () => pending() || !writable() };
}
