import { createMemo, createSignal, createEffect, onCleanup, type Accessor } from "solid-js";
import { accountPreferenceOwner } from "./account-preferences";
import { createPlaybackAlarms } from "./playback-alarms";
import { readLibrarySelection } from "./selection-read";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import type { Album } from "./types";
import type { createPlayback } from "./playback";
import { alarmJob, getRuntimeInfo } from "../platform/desktop";
import type { QueueSearchItem } from "./queue-search";
import { alarmStorageKey, parseAlarms, timelyAlarmWake } from "./alarm-model";
import { t } from "../i18n";
/** Resolve the retained Aède intent at fire time through ordinary player admission. */
export function createAlarmPlayback(options: {
  session: Accessor<AccountSession | undefined>;
  source: Accessor<SourceId>;
  sessionFor: (source: SourceId) => AccountSession | undefined;
  chooseSource: (source: SourceId) => void;
  albums: Accessor<readonly Album[]>;
  scannedAt: () => number | undefined;
  player: ReturnType<typeof createPlayback>;
  cancelSleep: () => void;
}) {
  const [runtime, setRuntime] = createSignal<{
      supported: boolean;
      wakeId: string | null;
      wakeSource?: SourceId | null;
    }>(),
    [pending, setPending] = createSignal(false),
    [wakeError, setWakeError] = createSignal("");
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  void getRuntimeInfo()
    .then((info) => {
      if (!disposed) setRuntime(info.osAlarms ?? { supported: false, wakeId: null });
    })
    .catch(() => {
      if (!disposed) setRuntime({ supported: false, wakeId: null });
    });
  let wakeChosen = false;
  createEffect(() => {
    const info = runtime(),
      source = info?.wakeSource;
    const account = source ? options.sessionFor(source) : undefined;
    const owner = source && accountPreferenceOwner(account, source);
    setWakeError("");
    if (wakeChosen || !source || !owner || !info?.wakeId) return;
    try {
      const saved = parseAlarms(localStorage.getItem(alarmStorageKey(owner)), owner, source);
      if (saved.some((row) => timelyAlarmWake(row, info.wakeId ?? undefined, Date.now()))) {
        wakeChosen = true;
        options.chooseSource(source);
      }
    } catch {
      setWakeError(t("Impossible de lire le réveil système pour ce compte."));
    }
  });
  const scope = createMemo(() => {
    const identity = options.session(),
      source = options.source(),
      owner = accountPreferenceOwner(identity, source);
    return runtime() && owner && identity ? { owner, source, identity } : undefined;
  });
  const cleaned = new Set<string>(),
    attemptedCleanup = new Set<string>();
  const jobKey = (held: NonNullable<ReturnType<typeof scope>>, id: string) =>
    JSON.stringify([held.owner, id]);
  async function removeJob(held: NonNullable<ReturnType<typeof scope>>, id: string) {
    await alarmJob(held.source, held.identity, id);
    cleaned.add(jobKey(held, id));
  }
  const alarms = createPlaybackAlarms({
    wake: () => runtime()?.wakeId ?? undefined,
    scope,
    allowed: () => ["user", "admin"].includes(options.session()?.account.role ?? ""),
    storage: {
      getItem: (key) => localStorage.getItem(key),
      setItem: (key, value) => localStorage.setItem(key, value),
    },
    play: async (selection, current, item) => {
      const held = scope(),
        owner = held?.identity;
      if (!held || !owner || !current()) throw Error(t("Le compte du réveil a changé."));
      const valid = () => current() && held === scope();
      if (options.player.busy() || !options.player.canStart(`track:@phemios/${held.source}/queue`))
        throw Error(t("Le lecteur est occupé ou indisponible."));
      options.cancelSleep();
      let requested = false,
        resolved = false;
      await options.player.readSelection(async (admitted) => {
        requested = true;
        // Keep OS cleanup under the same generation as the canonical selection read.
        if (item.os) await removeJob(held, item.id);
        if (!valid() || !admitted()) return;
        const value = await readLibrarySelection(
          selection,
          owner,
          options.albums(),
          options.scannedAt(),
          () => valid() && admitted(),
        );
        resolved = value !== undefined && valid() && admitted();
        return resolved ? value : undefined;
      }, held.source);
      if (valid() && !requested) throw Error(t("Le lecteur est occupé ou indisponible."));
      if (valid() && !resolved) throw Error(t("Le réveil a été interrompu avant la lecture."));
      if (valid() && options.player.error()) throw Error(options.player.error());
    },
  });
  // Missed/failed one-time alarms must not leave annually recurring launchd entries.
  let cleanupOwner: ReturnType<typeof scope>;
  createEffect(() => {
    const held = scope();
    if (cleanupOwner !== held) {
      cleanupOwner = held;
      attemptedCleanup.clear();
    }
    if (
      !held ||
      pending() ||
      !runtime()?.supported ||
      !["user", "admin"].includes(held.identity.account.role)
    )
      return;
    for (const item of alarms.items()) {
      const key = jobKey(held, item.id);
      if (
        !item.os ||
        !["missed", "failed"].includes(item.status) ||
        cleaned.has(key) ||
        attemptedCleanup.has(key)
      )
        continue;
      attemptedCleanup.add(key);
      void removeJob(held, item.id).catch((failure) => {
        if (!disposed && scope() === held)
          alarms.fail(item.id, failure instanceof Error ? failure.message : String(failure));
      });
    }
  });
  const nativeSupported = () => runtime()?.supported === true && options.source() === "local";
  const nativeReason = () =>
    options.source() !== "local"
      ? t(
          "Le lancement automatique nécessite la bibliothèque locale. Une session serveur demande une reconnexion après fermeture.",
        )
      : t(
          "Le lancement système nécessite une App Phémios installée sur macOS et sa prochaine reconstruction.",
        );
  return {
    ...alarms,
    error: () => wakeError() || alarms.error(),
    pending,
    osSupported: nativeSupported,
    osReason: nativeReason,
    async add(at: number, selection: QueueSearchItem, os = false) {
      const held = scope();
      if (!held || pending()) return false;
      const id = crypto.randomUUID();
      if (os && !nativeSupported()) {
        alarms.fail("", nativeReason());
        return false;
      }
      if (os && (at - Date.now() < 60000 || at - Date.now() > 360 * 86400000)) {
        alarms.fail(
          "",
          t(
            "Le lancement système nécessite une App macOS installée et une date entre une minute et 360 jours.",
          ),
        );
        return false;
      }
      if (!alarms.add(at, selection, { id, os })) return false;
      if (!os) return true;
      setPending(true);
      let activated = false;
      try {
        await alarmJob(held.source, held.identity, id, at);
        if (held !== scope() || disposed) return false;
        activated = alarms.activate(id);
        return activated;
      } catch (failure) {
        if (held === scope() && !disposed)
          alarms.fail(id, failure instanceof Error ? failure.message : String(failure));
        return false;
      } finally {
        if (!activated) {
          try {
            await removeJob(held, id);
          } catch {
            if (held === scope() && !disposed)
              alarms.fail(
                id,
                t(
                  "La tâche système n’a pas pu être supprimée. Réessayez depuis la liste des réveils.",
                ),
              );
          }
        }
        if (!disposed) setPending(false);
      }
    },
    async remove(id: string) {
      const held = scope(),
        row = alarms.items().find((item) => item.id === id);
      if (!held || !row || pending()) return false;
      alarms.retire(id);
      setPending(true);
      try {
        if (row.os) await removeJob(held, id);
        return held === scope() && !disposed && alarms.remove(id);
      } catch (failure) {
        if (held === scope() && !disposed)
          alarms.fail(id, failure instanceof Error ? failure.message : String(failure));
        return false;
      } finally {
        if (!disposed) setPending(false);
      }
    },
  };
}
