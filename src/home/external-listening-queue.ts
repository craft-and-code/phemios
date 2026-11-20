import { createSignal } from "solid-js";
import { sourceCapabilities } from "../library/album-visibility";
import { requestAede } from "../platform/desktop";
import { t } from "../i18n";
import {
  externalDay,
  externalKey,
  type ExternalKind,
  type ExternalEvidence,
  type ExternalOwner,
  type ExternalReport,
} from "./external-listening-model";

/** Session checks remain live; capture never supplies a later owner for an existing visit. */
export type ExternalListeningInput = {
  capture: (kind: ExternalKind) => ExternalOwner | undefined;
  session: (source: ExternalOwner["source"]) => ExternalOwner["owner"] | undefined;
  report?: (message: string) => void;
  supported?: (scope: ExternalOwner, kind: ExternalKind) => Promise<boolean>;
  programmesSupported?: (scope: ExternalOwner, kind: ExternalKind) => Promise<boolean>;
  post?: (scope: ExternalOwner, report: ExternalReport) => Promise<unknown>;
  randomId?: () => string;
};
type Pending = ExternalEvidence & { key?: string };
const maxPending = 32;
/** One bounded, owner-bound queue retries cumulative evidence under its original opaque ID. */
export function createExternalListeningQueue(input: ExternalListeningInput) {
  const [error, setError] = createSignal(""),
    [pending, setPending] = createSignal(0),
    [reported, setReported] = createSignal<{ scope: ExternalOwner; revision: number }>();
  const records = new Map<string, Pending>();
  let revision = 0;
  let visible = true,
    failureOwner: ExternalOwner | undefined,
    flight: Promise<void> | undefined;
  const current = (scope: ExternalOwner) =>
    input.session(scope.source) === scope.owner &&
    ["user", "admin"].includes(scope.owner.account.role);
  const supported =
    input.supported ??
    (async (scope: ExternalOwner, kind: ExternalKind) => {
      const capabilities = await sourceCapabilities(scope.source, scope.owner);
      return (
        capabilities.includes("external_listening_v1") &&
        (kind !== "video" || capabilities.includes("video_history_v1"))
      );
    });
  const programmesSupported =
    input.programmesSupported ??
    (async (scope: ExternalOwner, kind: ExternalKind) =>
      (await sourceCapabilities(scope.source, scope.owner)).includes(
        kind === "video" ? "video_history_metadata_v1" : kind + "_history_v1",
      ));
  const post =
    input.post ??
    ((scope: ExternalOwner, body: ExternalReport) =>
      requestAede("/api/me/v1/external-listening", {}, "POST", body, scope.source, scope.owner));
  function notify() {
    if (visible) setPending(records.size);
  }
  function fail(scope: ExternalOwner, value: unknown) {
    if (!visible || !current(scope)) return;
    const message = value instanceof Error ? value.message : t("Réponse Aède invalide.");
    failureOwner = scope;
    setError(message);
    if (visible && current(scope)) input.report?.(message);
  }
  function prune() {
    for (const [id, record] of records) {
      if (!current(record.scope)) records.delete(id);
      else if (Date.now() - record.started_at * 1000 > externalDay) {
        records.delete(id);
        fail(record.scope, Error(t("L’enregistrement de cette écoute a expiré.")));
      }
    }
    if (failureOwner && !current(failureOwner)) {
      failureOwner = undefined;
      if (visible) setError("");
    }
    notify();
  }
  function enqueue(record: ExternalEvidence) {
    if (!visible || !current(record.scope) || record.duration_ms <= 0) return false;
    prune();
    const held = records.get(record.event_id);
    if (held) {
      if (
        held.scope.owner !== record.scope.owner ||
        held.scope.source !== record.scope.source ||
        held.selection.kind !== record.selection.kind ||
        held.selection.identity !== record.selection.identity ||
        held.started_at !== record.started_at ||
        held.selection.title !== record.selection.title
      ) {
        fail(record.scope, Error(t("Réponse Aède invalide.")));
        return false;
      }
      held.duration_ms = Math.max(held.duration_ms, record.duration_ms);
    } else {
      if (records.size >= maxPending) {
        fail(record.scope, Error(t("Trop d’écoutes attendent leur enregistrement. Réessayez.")));
        return false;
      }
      records.set(record.event_id, { ...record });
    }
    notify();
    return true;
  }
  async function drain() {
    prune();
    while (records.size) {
      const record = records.values().next().value as Pending | undefined;
      if (!record) break;
      if (!current(record.scope)) {
        records.delete(record.event_id);
        continue;
      }
      try {
        const available = await supported(record.scope, record.selection.kind);
        if (!current(record.scope) || records.get(record.event_id) !== record) continue;
        if (!available) {
          records.delete(record.event_id);
          continue;
        }
        record.key ??= await externalKey(record.selection);
        if (!current(record.scope) || records.get(record.event_id) !== record) continue;
        const withLabels =
          (record.selection.broadcasts?.length ||
            record.selection.artist ||
            record.selection.album) &&
          (await programmesSupported(record.scope, record.selection.kind));
        if (!current(record.scope) || records.get(record.event_id) !== record) continue;
        // Duration and programme can both advance while the feature check is in flight.
        const labels = withLabels ? record.selection.broadcasts : undefined;
        const body: ExternalReport = {
          ...(withLabels && record.selection.artist && { artist: record.selection.artist }),
          ...(withLabels && record.selection.album && { album: record.selection.album }),
          ...(labels?.length ? { broadcasts: labels } : {}),
          kind: record.selection.kind,
          event_id: record.event_id,
          key: record.key,
          title: record.selection.title,
          started_at: record.started_at,
          duration_ms: record.duration_ms,
        };
        const value = (await post(record.scope, body)) as {
          accepted?: unknown;
          client_declared?: unknown;
        } | null;
        if (!current(record.scope) || records.get(record.event_id) !== record) continue;
        if (value?.accepted !== true || value.client_declared !== true)
          throw Error(t("Réponse Aède invalide."));
        if (visible) setReported({ scope: record.scope, revision: ++revision });
        if (record.duration_ms <= body.duration_ms) records.delete(record.event_id);
      } catch (failure) {
        if (records.get(record.event_id) !== record || !current(record.scope)) continue;
        fail(record.scope, failure);
        // One current-owner failure per flush avoids flooding an unavailable service.
        records.delete(record.event_id);
        records.set(record.event_id, record);
        break;
      }
    }
    if (visible && !records.size) {
      setError("");
      failureOwner = undefined;
    }
    notify();
  }
  function flush() {
    if (flight) return flight;
    prune();
    if (!records.size) return Promise.resolve();
    const work = drain();
    flight = work;
    void work.finally(() => {
      if (flight === work) flight = undefined;
    });
    return work;
  }
  return {
    enqueue,
    fail,
    flush,
    prune,
    current,
    error,
    pending,
    reported,
    dispose() {
      visible = false;
    },
  };
}
