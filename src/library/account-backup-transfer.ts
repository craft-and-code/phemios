import { createEffect, createSignal, onCleanup } from "solid-js";
import { t } from "../i18n";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import { parseDocumentPreview, type DocumentPreview } from "./library-tools";
interface Options {
  source: () => SourceId;
  owner: () => AccountSession | undefined;
  require: (source: SourceId, owner: AccountSession) => Promise<void>;
  export: (source: SourceId, owner: AccountSession) => Promise<boolean>;
  preview: (source: SourceId, owner: AccountSession) => Promise<unknown>;
  apply: (source: SourceId, owner: AccountSession, ticket: number) => Promise<unknown>;
  cancel: (source: SourceId, owner: AccountSession, ticket: number) => Promise<void>;
  applied: (source: SourceId) => Promise<void>;
}
/** Native immutable previews and every continuation retain the exact requesting source/login. */
export function createAccountBackupTransfer(options: Options) {
  const [busy, setBusy] = createSignal(false),
    [preview, setPreview] = createSignal<DocumentPreview | null>(null),
    [confirm, setConfirm] = createSignal(false),
    [error, setError] = createSignal(""),
    [message, setMessage] = createSignal("");
  let alive = true,
    sequence = 0;
  let heldPreview: { source: SourceId; owner: AccountSession; ticket: number } | undefined;
  function cancel() {
    const held = heldPreview;
    heldPreview = undefined;
    setPreview(null);
    setConfirm(false);
    // Retirement is best effort; native tickets are owner-bound, single-use and expire.
    if (held) void options.cancel(held.source, held.owner, held.ticket).catch(() => {});
  }
  createEffect(() => {
    options.source();
    options.owner();
    sequence++;
    cancel();
    setBusy(false);
    setError("");
    setMessage("");
  });
  onCleanup(() => {
    alive = false;
    sequence++;
    cancel();
  });
  async function run(
    write: boolean,
    work: (source: SourceId, owner: AccountSession, current: () => boolean) => Promise<void>,
  ) {
    const owner = options.owner(),
      source = options.source();
    if (!alive || busy() || !owner || (write && owner.account.role === "auditor")) return;
    const ticket = ++sequence;
    const current = () =>
      alive && ticket === sequence && options.source() === source && options.owner() === owner;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await options.require(source, owner);
      if (!current()) return;
      await work(source, owner, current);
    } catch (error) {
      if (current()) setError(error instanceof Error ? error.message : String(error));
    } finally {
      if (current()) setBusy(false);
    }
  }
  return {
    busy,
    preview,
    confirm,
    error,
    message,
    cancel,
    dismissConfirmation: () => setConfirm(false),
    askRestore: () => {
      if (!busy() && heldPreview) setConfirm(true);
    },
    export: () =>
      run(false, async (source, owner, current) => {
        if ((await options.export(source, owner)) && current())
          setMessage(t("Sauvegarde personnelle exportée."));
      }),
    examine: () =>
      run(true, async (source, owner, current) => {
        cancel();
        const result = parseDocumentPreview(await options.preview(source, owner));
        if (!current()) return;
        if (result && result.kind !== "account") throw Error(t("Sauvegarde personnelle invalide."));
        heldPreview = result ? { source, owner, ticket: result.ticket } : undefined;
        setPreview(result);
      }),
    restore: () => {
      if (!confirm() || !heldPreview) return Promise.resolve();
      const held = heldPreview;
      return run(true, async (source, owner, current) => {
        if (source !== held.source || owner !== held.owner) return;
        setConfirm(false);
        setPreview(null);
        heldPreview = undefined;
        const result = (await options.apply(source, owner, held.ticket)) as {
          applied?: boolean;
          reconnect_required?: boolean;
        };
        if (!current()) return;
        if (result?.applied !== true || result.reconnect_required !== false)
          throw Error(t("Restauration personnelle non confirmée."));
        setMessage(t("Les données de votre compte ont été restaurées."));
        await options.applied(source);
      });
    },
  };
}

/** A live or paused transport must be stopped before replacing its persisted listening state. */
export function canRestoreAccount(phases: readonly string[], externalActive: boolean): boolean {
  return (
    !externalActive &&
    !phases.some((phase) =>
      ["playing", "paused", "connecting", "loading", "buffering"].includes(phase),
    )
  );
}
