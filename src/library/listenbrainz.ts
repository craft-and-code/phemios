import { createEffect, createSignal, on, onCleanup } from "solid-js";
import { getRuntimeInfo, listenBrainzRequest } from "../platform/desktop";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import { t } from "../i18n";
export interface ListenBrainzStatus {
  configured: boolean;
  username: string | null;
  enabled: boolean;
  pending: number;
  sent: number;
  last_sent_at: number | null;
  retry_at: number;
  error: string | null;
}
export type ListenBrainzChange =
  | { action: "read" | "sync" | "remove" }
  | { action: "save_token"; token: string }
  | { action: "set_enabled"; enabled: boolean };
/** Only non-secret native metadata is admitted to the interface. */
export function parseListenBrainzStatus(raw: unknown): ListenBrainzStatus {
  const v = raw as Partial<ListenBrainzStatus> | null;
  const count = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
  if (
    !v ||
    typeof v.configured !== "boolean" ||
    typeof v.enabled !== "boolean" ||
    !(
      v.username === null ||
      (typeof v.username === "string" && v.username.trim().length > 0 && v.username.length <= 1024)
    ) ||
    !count(v.pending) ||
    v.pending! > 512 ||
    !count(v.sent) ||
    !count(v.retry_at) ||
    !(v.last_sent_at === null || count(v.last_sent_at)) ||
    !(v.error === null || (typeof v.error === "string" && v.error.length <= 2048)) ||
    (v.enabled && !v.configured) ||
    v.configured !== (v.username !== null)
  )
    throw Error(t("Réponse ListenBrainz invalide."));
  return {
    configured: v.configured,
    username: v.username!,
    enabled: v.enabled,
    pending: v.pending!,
    sent: v.sent!,
    last_sent_at: v.last_sent_at!,
    retry_at: v.retry_at!,
    error: v.error!,
  };
}
/** Optional native collection survives navigation; replaced accounts retire every pending reply. */
export function createListenBrainz(options: {
  native: boolean;
  session: (source: SourceId) => AccountSession | undefined;
  checkpoint: (source: SourceId) => string | undefined;
  playing: (source: SourceId) => boolean;
}) {
  const [supported, setSupported] = createSignal<boolean>();
  const [capabilityError, setCapabilityError] = createSignal("");
  const [statuses, setStatuses] = createSignal<Partial<Record<SourceId, ListenBrainzStatus>>>({});
  const [errors, setErrors] = createSignal<Partial<Record<SourceId, string>>>({});
  const [active, setActive] = createSignal<Partial<Record<SourceId, AccountSession>>>({});
  let alive = true;
  const again = new Map<SourceId, AccountSession>();
  const capability = options.native
    ? getRuntimeInfo()
        .then((info) => {
          const value = info.capabilities?.includes("listenbrainz_v1") === true;
          if (alive) setSupported(value);
          return value;
        })
        .catch((error) => {
          if (alive) {
            setSupported(false);
            setCapabilityError(String(error));
          }
          return false;
        })
    : Promise.resolve(false);
  if (!options.native) setSupported(false);
  onCleanup(() => {
    alive = false;
    again.clear();
  });
  async function changeRequest(source: SourceId, change: ListenBrainzChange): Promise<boolean> {
    const owner = options.session(source);
    if (!alive || !owner) return false;
    if (active()[source] === owner) {
      if (change.action === "sync") again.set(source, owner);
      return false;
    }
    const current = () => alive && options.session(source) === owner;
    setActive((rows) => ({ ...rows, [source]: owner }));
    setErrors((rows) => ({ ...rows, [source]: "" }));
    try {
      if (!(await capability)) throw Error(t("Mettez à jour Phémios pour utiliser ListenBrainz."));
      if (!current()) return false;
      const raw = await listenBrainzRequest(source, owner, change);
      if (!current()) return false;
      setStatuses((rows) => ({ ...rows, [source]: parseListenBrainzStatus(raw) }));
      return true;
    } catch (error) {
      if (current()) setErrors((rows) => ({ ...rows, [source]: String(error) }));
      return false;
    } finally {
      if (alive && active()[source] === owner)
        setActive((rows) => {
          const next = { ...rows };
          delete next[source];
          return next;
        });
      if (again.get(source) === owner) {
        again.delete(source);
        if (current() && statuses()[source]?.enabled)
          void changeRequest(source, { action: "sync" });
      }
    }
  }
  const due = (source: SourceId) => {
    const status = statuses()[source];
    return (
      status?.enabled &&
      options.session(source)?.account.role !== "auditor" &&
      (options.playing(source) || (status.pending > 0 && status.retry_at * 1000 <= Date.now()))
    );
  };
  for (const source of ["local", "server"] as const) {
    createEffect(
      on(
        () => options.session(source),
        (owner) => {
          setStatuses((rows) => {
            const next = { ...rows };
            delete next[source];
            return next;
          });
          setErrors((rows) => ({ ...rows, [source]: "" }));
          if (!owner || !options.native) return;
          let retired = false;
          void capability.then(async (available) => {
            if (!available || retired) return;
            if (await changeRequest(source, { action: "read" }))
              if (!retired && due(source)) void changeRequest(source, { action: "sync" });
          });
          const timer = setInterval(() => {
            if (!retired && due(source)) void changeRequest(source, { action: "sync" });
          }, 30_000);
          onCleanup(() => {
            retired = true;
            clearInterval(timer);
          });
        },
      ),
    );
    createEffect(
      on(
        () => options.checkpoint(source),
        (checkpoint) => {
          if (checkpoint && statuses()[source]?.enabled)
            void changeRequest(source, { action: "sync" });
        },
      ),
    );
  }
  return {
    supported,
    status: (source: SourceId) => statuses()[source],
    error: (source: SourceId) => errors()[source] || statuses()[source]?.error || capabilityError(),
    busy: (source: SourceId) => !!active()[source] && active()[source] === options.session(source),
    change: changeRequest,
  };
}
