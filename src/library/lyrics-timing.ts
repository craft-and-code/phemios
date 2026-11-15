import { createStore } from "solid-js/store";
import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
import { referenceSource } from "./sources";

type LyricsTiming = { available: boolean; synced: boolean | undefined };

/** Share verified timing between views without retaining the text or the account. */
export function createLyricsTiming() {
  function sessionTiming() {
    const [tracks, setTrack] = createStore<Record<string, LyricsTiming | undefined>>({});
    return { tracks, setTrack, tickets: new Map<string, number>() };
  }
  const owners = new WeakMap<AccountSession, ReturnType<typeof sessionTiming>>();
  function timingFor(owner: AccountSession) {
    let timing = owners.get(owner);
    if (!timing) owners.set(owner, (timing = sessionTiming()));
    return timing;
  }
  const summaries = new WeakMap<AccountSession, Promise<boolean>>();
  let serial = 0;
  return {
    current(reference: string, owner: AccountSession | undefined) {
      return owner && timingFor(owner).tracks[reference];
    },
    observe(reference: string, owner: AccountSession) {
      const ticket = ++serial;
      return (timing: LyricsTiming) => {
        const { tracks, setTrack, tickets } = timingFor(owner);
        if ((tickets.get(reference) ?? 0) > ticket) return;
        tickets.delete(reference);
        tickets.set(reference, ticket);
        if (tickets.size > 1024) {
          const oldest = tickets.keys().next().value!;
          tickets.delete(oldest);
          setTrack(oldest, undefined);
        }
        const prior = tracks[reference];
        if (prior?.available !== timing.available || prior?.synced !== timing.synced)
          setTrack(reference, timing);
      };
    },
    async summary(reference: string, owner: AccountSession): Promise<LyricsTiming | undefined> {
      const origin = referenceSource(reference);
      let supported = summaries.get(owner);
      if (!supported) {
        supported = requestAede<{ capabilities?: string[] }>(
          "/api/v1/status",
          {},
          "GET",
          null,
          origin,
          owner,
        ).then(
          (info) => info.capabilities?.includes("lyrics_timing_summary") === true,
          () => {
            summaries.delete(owner);
            return false;
          },
        );
        summaries.set(owner, supported);
      }
      if (!(await supported)) return;
      const answer = await requestAede<{
        track: string;
        available: boolean;
        synced: boolean | null;
      }>("/api/v1/lyrics", { track: reference, summary: "true" }, "GET", null, origin, owner);
      if (
        answer?.track !== reference ||
        typeof answer.available !== "boolean" ||
        (answer.available ? typeof answer.synced !== "boolean" : answer.synced !== null)
      )
        throw new Error(t("Paroles Aède invalides."));
      return { available: answer.available, synced: answer.synced ?? undefined };
    },
  };
}
