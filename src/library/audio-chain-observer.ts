import { createEffect, createMemo, createSignal, onCleanup, untrack } from "solid-js";
import { observeAudio, type AudioObservation } from "./audio-chain";
/** Shared single-flight reads; expired or hidden observations never remain current evidence. */
export function createAudioChainObserver(options: {
  owner: () => unknown;
  route: () => "media" | "network" | "local";
  read: () => Promise<unknown>;
}) {
  const [users, setUsers] = createSignal(0),
    [observation, setObservation] = createSignal<AudioObservation>({
      chain: null,
      state: "unknown",
      reason: "En attente du moteur audio.",
    });
  const watching = createMemo(() => users() > 0);
  let pending: Promise<unknown> | undefined;
  createEffect(() => {
    const owner = options.owner(),
      route = options.route(),
      enabled = watching();
    let retired = false,
      reading = false,
      timer: ReturnType<typeof setTimeout> | undefined,
      expiry: ReturnType<typeof setTimeout> | undefined;
    const unavailable = () =>
      setObservation({
        chain: null,
        state: "unknown",
        reason: "La télémétrie audio est indisponible.",
      });
    function armExpiry() {
      clearTimeout(expiry);
      expiry = setTimeout(() => {
        expiry = undefined;
        if (!retired) unavailable();
      }, 3000);
    }
    setObservation({
      chain: null,
      state: owner ? "unknown" : "idle",
      reason: owner
        ? "En attente du moteur audio."
        : "Connectez-vous pour observer la chaîne audio.",
    });
    async function tick() {
      if (retired || reading) return;
      if (document.hidden) {
        unavailable();
        return;
      }
      reading = true;
      if (expiry === undefined) armExpiry();
      try {
        if (pending) {
          await pending.catch(() => {});
          if (retired) return;
        }
        const job = options.read();
        pending = job;
        let raw: unknown;
        try {
          raw = await job;
        } finally {
          if (pending === job) pending = undefined;
        }
        if (!retired && !document.hidden) {
          setObservation(observeAudio(raw, route));
          armExpiry();
        }
      } catch {
        if (!retired) unavailable();
      } finally {
        reading = false;
        if (!retired && !document.hidden) timer = setTimeout(() => void tick(), 1000);
      }
    }
    const visibility = () => {
      clearTimeout(timer);
      clearTimeout(expiry);
      expiry = undefined;
      if (document.hidden) unavailable();
      else if (!reading) void tick();
      else armExpiry();
    };
    if (owner && enabled) {
      document.addEventListener?.("visibilitychange", visibility);
      void tick();
    }
    onCleanup(() => {
      retired = true;
      clearTimeout(timer);
      clearTimeout(expiry);
      document.removeEventListener?.("visibilitychange", visibility);
    });
  });
  return {
    observation,
    watch: () => {
      setUsers((n) => n + 1);
      let closed = false;
      return () => {
        if (!closed) {
          closed = true;
          untrack(() => setUsers((n) => Math.max(0, n - 1)));
        }
      };
    },
  };
}
