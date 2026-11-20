import { createSignal, onCleanup, untrack } from "solid-js";
import { createParentalConsumption } from "../library/parental-media-clock";
import {
  listeningLabel,
  podcastListening,
  radioListening,
  externalDay,
  type ExternalKind,
  type ExternalOwner,
  type ExternalSelection,
  type VideoPlaybackStatus,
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
  const [active, setActive] = createSignal(new Map<ExternalKind, Event>());
  function setVisit(kind: ExternalKind, visit?: Event) {
    setActive((current) => {
      const next = new Map(current);
      if (visit) next.set(kind, visit);
      else next.delete(kind);
      return next;
    });
  }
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
    const held = untrack(active).get(kind);
    if (!held) return;
    held.clock.playing(false);
    sample(held);
    setVisit(kind);
  }
  const initialSamples = new Map<ExternalKind, ReturnType<typeof setTimeout>>();
  function audible(held: Event, playing: boolean) {
    if (playing && held.started === undefined) {
      held.started = Math.floor(Date.now() / 1000);
      const kind = held.selection.kind;
      clearTimeout(initialSamples.get(kind));
      initialSamples.set(
        kind,
        setTimeout(() => {
          initialSamples.delete(kind);
          if (!alive || untrack(active).get(kind) !== held || held.sent) return;
          sample(held);
          void queue.flush();
        }, 1_000),
      );
    }
    held.clock.playing(playing);
  }
  function rotate(kind: ExternalKind, held: Event) {
    if (
      held.started === undefined ||
      (held.clock.read() < rollAfter && Date.now() - held.started * 1000 < rollAfter)
    )
      return held;
    finish(kind);
    const selection = { ...held.selection };
    if (kind === "radio") delete selection.broadcasts;
    const next = event(held.scope, selection);
    if (next) setVisit(kind, next);
    return next;
  }
  function begin(scope: ExternalOwner, selection: ExternalSelection) {
    const held = untrack(active).get(selection.kind);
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
      if (next) setVisit(selection.kind, next);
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
    let held = untrack(active).get(kind);
    if (!held) return;
    if (!queue.current(held.scope)) {
      setVisit(kind);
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
    for (const [kind, held] of untrack(active))
      if (!queue.current(held.scope)) {
        held.clock.playing(false);
        setVisit(kind);
      }
    queue.prune();
  }
  function flush() {
    retire();
    for (const [kind, initial] of untrack(active)) {
      const held = rotate(kind, initial);
      if (!held) continue;
      if (held !== initial) audible(held, statuses.get(kind) === "playing" && !suspended);
      sample(held);
    }
    return queue.flush();
  }
  function suspend() {
    if (!alive) return;
    if (!suspended) {
      suspended = true;
      for (const held of untrack(active).values()) held.clock.playing(false);
    }
    return flush();
  }
  function resume() {
    if (!alive || !suspended) return;
    suspended = false;
    retire();
    for (const [kind, initial] of untrack(active)) {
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
    for (const timer of initialSamples.values()) clearTimeout(timer);
    for (const kind of untrack(active).keys()) finish(kind);
    void queue.flush();
    alive = false;
    queue.dispose();
  }
  onCleanup(dispose);
  return {
    currentOwner: (kind: ExternalKind) => active().get(kind)?.scope,
    broadcast(uuid: string, value: string) {
      const held = untrack(active).get("radio");
      if (!held || !queue.current(held.scope) || held.selection.identity !== uuid) return;
      const label = listeningLabel(value, "", 256);
      const rows = held.selection.broadcasts ?? [];
      if (label && rows.at(-1) !== label) held.selection.broadcasts = [...rows.slice(-31), label];
    },
    beginRadio: (station: Parameters<typeof radioListening>[0]) =>
      capture("radio", () => radioListening(station)),
    beginPodcast: (
      feed: Parameters<typeof podcastListening>[0],
      episode: Parameters<typeof podcastListening>[1],
    ) => capture("podcast", () => podcastListening(feed, episode)),
    observeVideo(
      scope: ExternalOwner,
      reference: string,
      video: { id: string; title: string; artist?: string | undefined; album?: string | undefined },
      status: VideoPlaybackStatus,
    ) {
      if (!alive || !queue.current(scope)) return;
      const identity = JSON.stringify([reference, video.id]);
      const held = untrack(active).get("video");
      const same =
        held?.scope.owner === scope.owner &&
        held?.scope.source === scope.source &&
        held.selection.identity === identity;
      if (!same) {
        if (status !== "playing") return;
        begin(scope, {
          kind: "video",
          identity,
          group: identity,
          ...(video.artist?.trim() && { artist: listeningLabel(video.artist, "") }),
          ...(video.album?.trim() && { album: listeningLabel(video.album, "") }),
          title: listeningLabel(video.title, "Vidéo"),
        });
      }
      observe("video", status);
    },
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
