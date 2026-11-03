import { createEffect, createSignal, on, onCleanup } from "solid-js";
import { t } from "../i18n";
export interface SleepTarget {
  fade: (milliseconds: number, signal: AbortSignal) => Promise<void>;
}
export interface SleepTimerView {
  phase: "idle" | "running" | "fading";
  remainingMs: number;
  error: string;
  unavailable?: string | undefined;
  onStart: (minutes: string) => boolean;
  onCancel: () => void;
}
/** Session-wide deadline and cancellation survive Home navigation; transport adapters own the actual fade. */
export function createSleepTimer(options: {
  identity: () => unknown;
  target: () => SleepTarget | undefined;
  unavailable?: () => string;
  now?: () => number;
}) {
  const now = options.now ?? (() => Math.floor(performance.now()));
  const [phase, setPhase] = createSignal<SleepTimerView["phase"]>("idle"),
    [remainingMs, setRemaining] = createSignal(0),
    [error, setError] = createSignal("");
  let deadline = 0,
    generation = 0,
    timer: ReturnType<typeof setTimeout> | undefined,
    active: AbortController | undefined;
  function cancel() {
    generation++;
    clearTimeout(timer);
    timer = undefined;
    active?.abort();
    active = undefined;
    setPhase("idle");
    setRemaining(0);
    setError("");
  }
  function tick() {
    setRemaining(Math.max(0, deadline - now()));
    if (phase() === "running" && remainingMs() === 0) {
      void expire(generation);
      return;
    }
    if (phase() !== "idle") timer = setTimeout(tick, 250);
  }
  async function expire(ticket: number) {
    setError("");
    try {
      const target = options.target();
      if (!target) {
        setPhase("idle");
        return;
      }
      const controller = new AbortController();
      active = controller;
      deadline = now() + 10000;
      setPhase("fading");
      tick();
      await target.fade(10000, controller.signal);
    } catch (failure) {
      if (
        ticket === generation &&
        !(failure instanceof DOMException && failure.name === "AbortError")
      )
        setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (ticket === generation) {
        clearTimeout(timer);
        timer = undefined;
        active = undefined;
        setPhase("idle");
        setRemaining(0);
      }
    }
  }
  function start(minutes: string) {
    const value = Number(minutes),
      next = now() + value * 60000;
    if (
      !/^[0-9]+$/.test(minutes) ||
      value <= 0 ||
      !Number.isSafeInteger(value) ||
      !Number.isSafeInteger(next)
    ) {
      setError(t("Indiquez un nombre entier positif de minutes."));
      return false;
    }
    const reason = options.unavailable?.();
    if (reason) {
      setError(reason);
      return false;
    }
    cancel();
    deadline = next;
    setPhase("running");
    tick();
    return true;
  }
  createEffect(on(options.identity, cancel, { defer: true }));
  onCleanup(cancel);
  return {
    phase,
    remainingMs,
    error,
    unavailable: () => options.unavailable?.() ?? "",
    start,
    cancel,
  };
}
