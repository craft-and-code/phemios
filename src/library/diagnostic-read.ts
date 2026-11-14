import { retryAedeReadOnRecovery } from "./aede-availability";
import { createMemo, createResource, createSignal, onCleanup } from "solid-js";
/** Read cancellation retires presentation admission; an already dispatched native request may finish. */
export interface ReadAdmission {
  current: () => boolean;
}
/** Reads retain owner-scoped confirmations, handle errors locally and refuse overlapping explicit retries. */
export function createDiagnosticRead<Scope extends object, Value>(
  scope: () => Scope | false,
  request: (scope: Scope, admission: ReadAdmission) => Promise<Value>,
  options?: {
    retainOnError?: boolean;
    /** A stable identity for the displayed page, excluding the publication being fetched. */
    retainWithin?: (scope: Scope) => unknown;
  },
) {
  const heldScope = createMemo(scope);
  const sameWindow = (previous: Scope, next: Scope) =>
    previous === next ||
    (!!options?.retainWithin && options.retainWithin(previous) === options.retainWithin(next));
  type Answer = { scope: Scope; data: Value | undefined; error: string };
  const [confirmed, setConfirmed] = createSignal<Answer>();
  const [active, setActive] = createSignal<{ scope: Scope; ticket: number }>();
  let disposed = false,
    recoveryAllowed = true,
    sequence = 0;
  onCleanup(() => {
    disposed = true;
    sequence++;
  });
  const [answer, { refetch }] = createResource(heldScope, async (held) => {
    const ticket = ++sequence;
    recoveryAllowed = true;
    setActive({ scope: held, ticket });
    const current = () => !disposed && heldScope() === held && active()?.ticket === ticket;
    try {
      const data = await request(held, { current });
      if (current()) setConfirmed({ scope: held, data, error: "" });
    } catch (failure) {
      if (current()) {
        const previous = confirmed();
        setConfirmed({
          scope: held,
          data:
            options?.retainOnError && previous && sameWindow(previous.scope, held)
              ? previous.data
              : undefined,
          error: failure instanceof Error ? failure.message : String(failure),
        });
      }
    } finally {
      if (!disposed && active()?.ticket === ticket) setActive(undefined);
    }
  });
  const admitted = createMemo(() => {
    const held = heldScope(),
      row = confirmed();
    return !disposed && held && row && sameWindow(row.scope, held) ? row : undefined;
  });
  const retry = () => {
    if (!disposed && !answer.loading && heldScope()) return refetch();
  };
  const currentError = () => {
    const row = admitted();
    return row?.scope === heldScope() ? (row?.error ?? "") : "";
  };
  retryAedeReadOnRecovery(() => (recoveryAllowed ? currentError() : undefined), retry);
  return {
    current: () => admitted()?.data,
    loading: () => !disposed && !!heldScope() && active()?.scope === heldScope(),
    pending: () => !disposed && !!heldScope() && answer.loading,
    error: currentError,
    cancel() {
      recoveryAllowed = false;
      setActive(undefined);
    },
    refetch: retry,
    acceptWrite(scope: Scope, data: Value) {
      if (disposed || heldScope() !== scope) return;
      // The validated write response supersedes any read started before it.
      setActive(undefined);
      setConfirmed({ scope, data, error: "" });
    },
    refetchAfterWrite() {
      // An admitted read can describe the pre-write state. Retire its ticket.
      if (!disposed && heldScope()) return refetch(false);
    },
  };
}
