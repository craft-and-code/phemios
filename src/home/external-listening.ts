import { onCleanup } from "solid-js";
import { createParentalConsumption } from "../library/parental-media-clock";
import {
  podcastListening,
  radioListening,
  externalDay,
  type ExternalKind,
  type ExternalOwner,
  type ExternalSelection,
} from "./external-listening-model";
import {
  createExternalListeningQueue,
  type ExternalListeningInput,
} from "./external-listening-queue";
type Status = "idle" | "connecting" | "playing" | "paused" | "ended" | "error";
type Event = {
  scope: ExternalOwner;
  selection: ExternalSelection;
  id: string;
  started?: number;
  sent: number;
  clock: ReturnType<typeof createParentalConsumption>;
};
/** Client-declared playing intervals; media positions and Aède's verified music history stay separate. */
export function createExternalListening(input: ExternalListeningInput) {
  const queue = createExternalListeningQueue(input);
  const active = new Map<ExternalKind, Event>();
  const statuses = new Map<ExternalKind, Status>();
  const rollAfter = externalDay - 3_600_000;
  let alive = true,
    suspended = false;
  function event(scope: ExternalOwner, selection: ExternalSelection): Event | undefined {
    try {
      return {
        scope,
        selection,
        id: input.randomId?.() ?? crypto.randomUUID(),
        sent: 0,
        clock: createParentalConsumption(externalDay / 1000),
      };
    } catch (failure) {
      queue.fail(scope, failure);
      return undefined;
    }
  }
  function sample(held: Event) {
    const duration = held.clock.read();
    if (
      held.started !== undefined &&
      duration > held.sent &&
      queue.enqueue({
        scope: held.scope,
        selection: held.selection,
        event_id: held.id,
        started_at: held.started,
        duration_ms: duration,
      })
    )
      held.sent = duration;
  }
  function finish(kind: ExternalKind) {
    const held = active.get(kind);
    if (!held) return;
    held.clock.playing(false);
    sample(held);
    active.delete(kind);
  }
  function audible(held: Event, playing: boolean) {
    if (playing && held.started === undefined) held.started = Math.floor(Date.now() / 1000);
    held.clock.playing(playing);
  }
  function rotate(kind: ExternalKind, held: Event) {
    if (
      held.started === undefined ||
      (held.clock.read() < rollAfter && Date.now() - held.started * 1000 < rollAfter)
    )
      return held;
    finish(kind);
    const next = event(held.scope, held.selection);
    if (next) active.set(kind, next);
    return next;
  }
  function begin(scope: ExternalOwner, selection: ExternalSelection) {
    const held = active.get(selection.kind);
    if (
      held &&
      held.scope.owner === scope.owner &&
      held.scope.source === scope.source &&
      held.selection.identity === selection.identity
    ) {
      held.clock.playing(false);
      sample(held);
    } else {
      finish(selection.kind);
      const next = event(scope, selection);
      if (next) active.set(selection.kind, next);
    }
    void queue.flush();
  }
  function capture(kind: ExternalKind, selection: () => ExternalSelection) {
    if (!alive) return;
    const scope = input.capture(kind);
    if (!scope || !queue.current(scope)) {
      finish(kind);
      return;
    }
    try {
      begin(scope, selection());
    } catch (failure) {
      finish(kind);
      queue.fail(scope, failure);
    }
  }
  function observe(kind: ExternalKind, status: Status) {
    statuses.set(kind, status);
    if (!alive) return;
    let held = active.get(kind);
    if (!held) return;
    if (!queue.current(held.scope)) {
      active.delete(kind);
      queue.prune();
      return;
    }
    if (["idle", "ended", "error"].includes(status)) finish(kind);
    else {
      if (status === "playing") held = rotate(kind, held);
      if (!held) return;
      audible(held, status === "playing" && !suspended);
      if (status !== "playing") sample(held);
    }
    if (status !== "playing") void queue.flush();
  }
  function retire() {
    for (const [kind, held] of active)
      if (!queue.current(held.scope)) {
        held.clock.playing(false);
        active.delete(kind);
      }
    queue.prune();
  }
  function flush() {
    retire();
    for (const [kind, initial] of active) {
      const held = rotate(kind, initial);
      if (!held) continue;
      if (held !== initial) audible(held, statuses.get(kind) === "playing" && !suspended);
      sample(held);
    }
    return queue.flush();
  }
  function suspend() {
    if (!alive || suspended) return;
    suspended = true;
    for (const held of active.values()) held.clock.playing(false);
    void flush();
  }
  function resume() {
    if (!alive || !suspended) return;
    suspended = false;
    retire();
    for (const [kind, initial] of active) {
      const held = rotate(kind, initial);
      if (held) audible(held, statuses.get(kind) === "playing");
    }
  }
  const timer = setInterval(() => {
    if (alive) void flush();
  }, 30_000);
  function dispose() {
    if (!alive) return;
    clearInterval(timer);
    for (const kind of active.keys()) finish(kind);
    void queue.flush();
    alive = false;
    queue.dispose();
  }
  onCleanup(dispose);
  return {
    beginRadio: (station: Parameters<typeof radioListening>[0]) =>
      capture("radio", () => radioListening(station)),
    beginPodcast: (
      feed: Parameters<typeof podcastListening>[0],
      episode: Parameters<typeof podcastListening>[1],
    ) => capture("podcast", () => podcastListening(feed, episode)),
    observe,
    flush,
    retry: flush,
    suspend,
    resume,
    retire,
    dispose,
    pending: queue.pending,
    error: queue.error,
    reported: queue.reported,
  };
}
