import { nextWeeklyAlarm, type WeeklyAlarm } from "./alarm-calendar";
import { createEffect, createSignal, onCleanup, untrack } from "solid-js";
import { t } from "../i18n";
import {
  alarmSelection,
  parseAlarms,
  timelyAlarmWake,
  alarmStorageKey,
  validateAlarmDeadline,
  type PlaybackAlarm,
} from "./alarm-model";
import type { SourceId } from "./sources";
import type { QueueSearchItem } from "./queue-search";
export type { PlaybackAlarm } from "./alarm-model";
/** One provider-owned scheduler survives Home navigation; saved claims prevent restart replay. */
export function createPlaybackAlarms(options: {
  scope: () => { owner: string; source: SourceId; identity: unknown } | undefined;
  allowed: () => boolean;
  storage: Pick<Storage, "getItem" | "setItem">;
  play: (selection: QueueSearchItem, current: () => boolean, item: PlaybackAlarm) => Promise<void>;
  wake?: () => string | undefined;
  now?: () => number;
  id?: () => string;
}) {
  const now = options.now ?? Date.now;
  const [items, setItems] = createSignal<PlaybackAlarm[]>([]),
    [error, setError] = createSignal(""),
    [blocked, setBlocked] = createSignal(false);
  let scope: ReturnType<typeof options.scope>,
    disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const retired = new Set<string>();
  const editing = new Set<PlaybackAlarm>();
  const current = (held: typeof scope) => !disposed && !!held && held === options.scope();
  const key = alarmStorageKey;
  function commit(next: PlaybackAlarm[]) {
    if (!current(scope) || blocked()) return false;
    try {
      const raw = JSON.stringify({ version: 1, owner: scope!.owner, items: next });
      parseAlarms(raw, scope!.owner, scope!.source);
      options.storage.setItem(key(scope!.owner), raw);
      setItems(next);
      setError("");
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      return false;
    }
  }
  function outcome(
    item: PlaybackAlarm,
    status: PlaybackAlarm["status"],
    message = "",
  ): PlaybackAlarm {
    if (!item.repeat) return { ...item, status, message };
    try {
      const at = nextWeeklyAlarm(item.repeat, Math.max(now(), item.at));
      return { ...item, at, status: "scheduled", message };
    } catch (failure) {
      return {
        ...item,
        status: "failed",
        message: failure instanceof Error ? failure.message : String(failure),
      };
    }
  }
  async function fire(item: PlaybackAlarm, held: typeof scope) {
    const valid = () =>
      current(held) &&
      options.allowed() &&
      !retired.has(item.id) &&
      items().some((row) => row.id === item.id && row.status === "starting");
    try {
      if (!valid()) return;
      await options.play(item.selection, valid, item);
      if (valid())
        commit(items().map((row) => (row.id === item.id ? outcome(row, "started") : row)));
    } catch (failure) {
      if (valid())
        commit(
          items().map((row) =>
            row.id === item.id
              ? outcome(
                  row,
                  "failed",
                  (failure instanceof Error ? failure.message : String(failure)).slice(0, 2048),
                )
              : row,
          ),
        );
    } finally {
      if (current(held)) scheduleTick();
    }
  }
  function scheduleTick() {
    clearTimeout(timer);
    if (items().some((row) => row.status === "scheduled")) timer = setTimeout(tick, 1000);
  }
  function tick() {
    clearTimeout(timer);
    if (!current(scope)) return;
    const due = items().filter(
      (row) => row.status === "scheduled" && row.at <= now() && !editing.has(row),
    );
    const candidate = due
      .filter((item) => now() - item.at <= 60000 && !retired.has(item.id))
      .sort((a, b) => b.at - a.at)[0];
    for (const item of due) {
      // Claim before playback; interruption cannot replay a previously admitted wake-up.
      const missed = !options.allowed() || candidate !== item;
      if (
        commit(
          items().map((row) =>
            row.id === item.id
              ? missed
                ? outcome(
                    row,
                    "missed",
                    t("Phémios ou la lecture était indisponible à l’heure prévue."),
                  )
                : { ...row, status: "starting", message: "" }
              : row,
          ),
        ) &&
        !missed
      )
        void fire(item, scope);
    }
    scheduleTick();
  }
  createEffect(() => {
    const next = options.scope();
    clearTimeout(timer);
    scope = next;
    retired.clear();
    editing.clear();
    setBlocked(false);
    setItems([]);
    setError("");
    if (!next) return;
    untrack(() => {
      try {
        const saved = parseAlarms(
          options.storage.getItem(key(next.owner)),
          next.owner,
          next.source,
        );
        setItems(saved);
        const restored = saved.map((row): PlaybackAlarm =>
          row.status === "arming" ||
          row.status === "starting" ||
          (row.status === "scheduled" &&
            row.at <= now() &&
            !timelyAlarmWake(row, options.wake?.(), now()))
            ? outcome(row, "missed", t("Phémios n’était pas disponible à l’heure prévue."))
            : row,
        );
        if (restored.some((row, i) => row !== saved[i]) && !commit(restored)) {
          setBlocked(true);
          setItems(restored);
          return;
        }
        tick();
      } catch (failure) {
        setBlocked(true);
        setError(failure instanceof Error ? failure.message : String(failure));
      }
    });
  });
  onCleanup(() => {
    disposed = true;
    clearTimeout(timer);
  });
  function editable(item: PlaybackAlarm) {
    return item.status === "scheduled" && items().includes(item) && !retired.has(item.id);
  }
  type AlarmSettings = { id: string; os: boolean; name?: string; repeat?: WeeklyAlarm };
  function prepare(
    requested: number | undefined,
    selection: QueueSearchItem,
    settings?: AlarmSettings,
    previous?: PlaybackAlarm,
  ) {
    try {
      if (!current(scope) || !options.allowed())
        throw Error(t("Connectez-vous à un compte autorisé à lire."));
      if (previous && !editable(previous)) throw Error(t("Ce réveil n’est plus modifiable."));
      const repeat = settings?.repeat;
      if (repeat && settings?.os)
        throw Error(t("Un réveil récurrent nécessite que Phémios reste ouvert."));
      const currentTime = now();
      const at = repeat ? nextWeeklyAlarm(repeat, currentTime) : (requested ?? NaN);
      validateAlarmDeadline(at, currentTime);
      if (
        items().some(
          (row) =>
            row !== previous &&
            ["scheduled", "arming", "starting"].includes(row.status) &&
            (Math.floor(row.at / 60000) === Math.floor(at / 60000) ||
              (repeat &&
                row.repeat?.time === repeat.time &&
                row.repeat.weekdays.some((day) => repeat.weekdays.includes(day)))),
        )
      )
        throw Error(t("Un réveil est déjà prévu à cette minute. Supprimez-le pour le remplacer."));
      if (!previous && items().length >= 32)
        throw Error(t("Trente-deux réveils maximum. Supprimez les anciens réveils."));
      const item: PlaybackAlarm = {
        id: previous?.id ?? settings?.id ?? (options.id ?? (() => crypto.randomUUID()))(),
        at,
        os: settings?.os ?? false,
        ...(settings?.name?.trim() ? { name: settings.name.trim() } : {}),
        ...(repeat ? { repeat } : {}),
        selection: alarmSelection(selection, scope!.source),
        status: previous || !settings?.os ? "scheduled" : "arming",
        message: "",
      };
      return item;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      return undefined;
    }
  }
  function save(item: PlaybackAlarm, previous?: PlaybackAlarm) {
    if (previous && (!editable(previous) || !options.allowed() || item.at <= now())) {
      setError(t("Ce réveil n’est plus modifiable."));
      return false;
    }
    if (!commit([...items().filter((row) => row !== previous), item].sort((a, b) => a.at - b.at)))
      return false;
    tick();
    return true;
  }
  return {
    items,
    error,
    report: setError,
    available: () => !!options.scope() && options.allowed() && !blocked(),
    activate(id: string) {
      const next = items().map((row): PlaybackAlarm =>
        row.id === id && row.status === "arming" ? { ...row, status: "scheduled" } : row,
      );
      const saved = commit(next);
      if (saved) tick();
      return saved;
    },
    retire(id: string) {
      retired.add(id);
    },
    fail(id: string, message: string) {
      retired.add(id);
      const saved = commit(
        items().map((row): PlaybackAlarm =>
          row.id === id ? { ...row, status: "failed", message: message.slice(0, 2048) } : row,
        ),
      );
      setError(message);
      return saved;
    },
    prepare,
    replace(previous: PlaybackAlarm, next: PlaybackAlarm) {
      return save(next, previous);
    },
    hold(item: PlaybackAlarm) {
      if (!editable(item) || editing.has(item)) return false;
      editing.add(item);
      return true;
    },
    release(item: PlaybackAlarm) {
      if (editing.delete(item)) tick();
    },
    add(at: number | undefined, selection: QueueSearchItem, settings?: AlarmSettings) {
      const item = prepare(at, selection, settings);
      return item ? save(item) : false;
    },
    remove(id: string) {
      if (!options.allowed()) return false;
      if (!commit(items().filter((row) => row.id !== id))) return false;
      retired.add(id);
      return true;
    },
  };
}
