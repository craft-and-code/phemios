import { retryAedeReadOnRecovery } from "./aede-availability";
import { createMemo, createResource, onCleanup, untrack } from "solid-js";
import { annotationScope } from "./annotation-scope";
import { parseAnnotationResponse } from "./annotation-loading";
import type { AccountSession, Annotation } from "./server";
/** Detail reads expose only their exact reference/session scope, including after logout.
 * Solid resources may retain a previous value while disabled or loading; this facade hides it.
 * Errors stay inside the optional panel. Refetch preserves same-owner drafts in the caller.
 */
export function createAnnotationRead(
  reference: () => string,
  session: () => AccountSession | undefined,
  request: (reference: string) => Promise<unknown>,
  confirmed?: () => Annotation | null | undefined,
) {
  const scope = annotationScope(reference, session);
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  const [answer, { refetch }] = createResource(
    () => (scope().session ? scope() : false),
    async (held) => {
      try {
        const before = confirmed ? JSON.stringify(untrack(confirmed) ?? null) : undefined;
        let raw = await request(held.reference);
        if (confirmed && scope() === held && JSON.stringify(untrack(confirmed) ?? null) !== before)
          raw = { reference: held.reference, annotation: untrack(confirmed) ?? null };
        return {
          scope: held,
          annotation: parseAnnotationResponse(raw, held.reference),
          error: "",
        };
      } catch (failure) {
        return {
          scope: held,
          annotation: undefined,
          error: failure instanceof Error ? failure.message : String(failure),
        };
      }
    },
  );
  const admitted = createMemo(() => {
    const held = scope(),
      row = answer();
    return !disposed && held.session && row?.scope === held ? row : undefined;
  });
  retryAedeReadOnRecovery(
    () => admitted()?.error,
    () => {
      if (!answer.loading && !disposed) return refetch();
    },
  );
  return {
    scope,
    current: () => (disposed ? undefined : admitted()?.annotation),
    loading: () => !!scope().session && answer.loading,
    error: () => (disposed ? "" : (admitted()?.error ?? "")),
    refetch,
  };
}
