import { prepareAlarmCalendar, type WeeklyAlarm } from "./alarm-calendar";
import { holidayCountry, detectHolidayCountry, isPublicHoliday } from "./public-holidays";
import { createMemo, createSignal, createEffect, onCleanup, type Accessor } from "solid-js";
import { accountPreferenceOwner } from "./account-preferences";
import { createPlaybackAlarms } from "./playback-alarms";
import { readLibrarySelection } from "./selection-read";
import { resolveAlarmQueue } from "./alarm-queue";
import { afterAedeReadContention } from "./aede-read-contention";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import type { Album } from "./types";
import type { createPlayback } from "./playback";
import { alarmJob, getRuntimeInfo } from "../platform/desktop";
import type { QueueSearchItem } from "./queue-search";
import {
  alarmStorageKey,
  parseAlarms,
  timelyAlarmWake,
  validateAlarmDeadline,
  type PlaybackAlarm,
} from "./alarm-model";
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
      if (
        item.repeat?.skipHolidays &&
        item.repeat.country &&
        (await isPublicHoliday(item.repeat.country, new Date(item.at)))
      )
        return;
      if (!valid()) return;
      if (options.player.busy() || !options.player.canStart(`track:@phemios/${held.source}/queue`))
        throw Error(t("Le lecteur est occupé ou indisponible."));
      options.cancelSleep();
      let requested = false,
        resolved = false;
      await options.player.readSelection(
        async (admitted) => {
          requested = true;
          // Keep OS cleanup under the same generation as the canonical selection read.
          if (item.os) await removeJob(held, item.id);
          if (!valid() || !admitted()) return;
          const stillCurrent = () => valid() && admitted();
          const read = (row: QueueSearchItem) =>
            readLibrarySelection(row, owner, options.albums(), options.scannedAt(), stillCurrent);
          const value = selection.alarmQueue
            ? await resolveAlarmQueue(
                selection.alarmQueue,
                held.source,
                (reference) =>
                  afterAedeReadContention(
                    () =>
                      read({
                        key: reference,
                        reference,
                        title: "",
                        detail: "",
                        source: held.source,
                      }),
                    stillCurrent,
                  ),
                stillCurrent,
              )
            : selection.radio
              ? {
                  items: [
                    {
                      radio: selection.radio,
                      reference: `radio:@phemios/${held.source}/${selection.radio.uuid}`,
                    },
                  ],
                }
              : await read(selection);
          resolved = value !== undefined && valid() && admitted();
          return resolved ? value : undefined;
        },
        held.source,
        undefined,
        true,
      );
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
  async function save(
    at: number | undefined,
    selection: QueueSearchItem,
    os = false,
    settings?: { name?: string; repeat?: WeeklyAlarm },
    previous?: PlaybackAlarm,
  ) {
    const held = scope();
    if (!held || pending()) return false;
    const id = previous?.id ?? crypto.randomUUID();
    if (os && !nativeSupported()) {
      alarms.report(nativeReason());
      return false;
    }
    const changeSystem = previous && (!!previous.os !== os || (os && previous.at !== at));
    try {
      if (!settings?.repeat)
        validateAlarmDeadline(at ?? NaN, Date.now(), os && (!previous || !!changeSystem));
    } catch (failure) {
      alarms.report(failure instanceof Error ? failure.message : String(failure));
      return false;
    }
    setPending(true);
    try {
      let repeat = settings?.repeat;
      if (repeat?.skipHolidays) {
        let country = "";
        try {
          country = previous?.repeat?.country || holidayCountry() || (await detectHolidayCountry());
          repeat = { ...repeat, country };
          await prepareAlarmCalendar(repeat, Date.now());
        } catch {
          if (!disposed && held === scope())
            alarms.report(
              country
                ? t("Calendrier des jours fériés indisponible pour ce pays.")
                : t(
                    "Calendrier indisponible. Choisissez votre pays dans Préférences → Langue et région.",
                  ),
            );
          return false;
        }
      }
      if (disposed || held !== scope()) return false;
      const prepared = { id, os, ...settings, ...(repeat ? { repeat } : {}) };
      if (previous) {
        const next = alarms.prepare(at, selection, prepared, previous);
        if (!next) return false;
        return changeSystem
          ? await editSystemAlarm(held, previous, next)
          : alarms.replace(previous, next);
      }
      if (!alarms.add(at, selection, prepared)) return false;
      if (!os) return true;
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
      }
    } finally {
      if (!disposed) setPending(false);
    }
  }

  async function editSystemAlarm(
    held: NonNullable<ReturnType<typeof scope>>,
    previous: PlaybackAlarm,
    next: PlaybackAlarm,
  ) {
    if (!alarms.hold(previous)) return false;
    const change = (at?: number) => alarmJob(held.source, held.identity, previous.id, at);
    let removalAttempted = false,
      previousRemoved = false,
      registrationAttempted = false;
    try {
      if (previous.os) {
        removalAttempted = true;
        await change();
        previousRemoved = true;
      }
      if (disposed || held !== scope()) throw Error(t("Le compte du réveil a changé."));
      if (next.os) {
        registrationAttempted = true;
        await change(next.at);
      }
      if (disposed || held !== scope()) throw Error(t("Le compte du réveil a changé."));
      if (!alarms.replace(previous, next)) throw Error(alarms.error());
      return true;
    } catch (failure) {
      try {
        if (registrationAttempted || (removalAttempted && !previousRemoved)) await change();
        if (removalAttempted) await change(previous.at);
        if (!disposed && held === scope())
          alarms.report(failure instanceof Error ? failure.message : String(failure));
      } catch {
        if (!disposed && held === scope())
          alarms.fail(
            previous.id,
            t("Impossible de rétablir le réveil système. Vérifiez la liste des réveils."),
          );
      }
      return false;
    } finally {
      alarms.release(previous);
    }
  }

  return {
    ...alarms,
    error: () => wakeError() || alarms.error(),
    pending,
    osSupported: nativeSupported,
    osReason: nativeReason,
    add: (
      at: number | undefined,
      selection: QueueSearchItem,
      os: boolean,
      settings?: { name?: string; repeat?: WeeklyAlarm },
    ) => save(at, selection, os, settings),
    update: (
      previous: PlaybackAlarm,
      at: number | undefined,
      selection: QueueSearchItem,
      os: boolean,
      settings?: { name?: string; repeat?: WeeklyAlarm },
    ) => save(at, selection, os, settings, previous),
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
