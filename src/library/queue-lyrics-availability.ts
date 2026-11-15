import { createMemo, createResource, createSignal, onCleanup } from "solid-js";
import { requestAede } from "../platform/desktop";
import { referenceSource } from "./sources";
import type { createLyricsTiming } from "./lyrics-timing";
import { parseLyrics } from "./lyrics";
import type { Job } from "./jobs";
import type { AccountSession } from "./server";
/** Probe all distinct occurrences serially and admit each answer only to its exact queue owners.
 * A later exact-track read supersedes an earlier retained-state probe of that same track.
 */
export function createQueueLyricAvailability(library: {
  timing?: ReturnType<typeof createLyricsTiming>;
  queue: () => readonly { reference: string }[];
  sessionFor: (reference: string) => AccountSession | undefined;
  jobs: () => readonly Job[];
}) {
  const identity = createMemo(
    () => {
      const references = [...new Set(library.queue().map((row) => row.reference))].sort();
      return { references, owners: references.map((reference) => library.sessionFor(reference)) };
    },
    undefined,
    {
      equals: (a, b) =>
        a.references.join("\n") === b.references.join("\n") &&
        a.owners.every((owner, index) => owner === b.owners[index]),
    },
  );
  type Identity = ReturnType<typeof identity>;
  const [state, setState] = createSignal<{
    held: Identity;
    entries: Map<string, { available: boolean; synced: boolean | undefined }>;
    error: string;
  }>();
  let disposed = false,
    serial = 0,
    generation = 0;
  const latest = new Map<string, number>();
  let latestIdentity: Identity | undefined;
  onCleanup(() => {
    disposed = true;
  });
  const current = (held: Identity) =>
    !disposed && identity() === held && held.owners.every(Boolean);
  async function read(reference: string, owner: AccountSession | undefined): Promise<boolean> {
    const held = identity(),
      ticket = ++serial;
    if (!owner || disposed || library.sessionFor(reference) !== owner) return false;
    if (latestIdentity !== held) {
      latest.clear();
      latestIdentity = held;
    }
    if (held.references.includes(reference)) latest.set(reference, ticket);
    const remember = library.timing?.observe(reference, owner);
    let timing = await library.timing?.summary(reference, owner);
    if (!timing) {
      const lyrics = parseLyrics(
        await requestAede(
          "/api/v1/lyrics",
          { track: reference },
          "GET",
          null,
          referenceSource(reference),
          owner,
        ),
        reference,
      );
      timing = {
        available: !!lyrics?.lines.some((line) => line.text.trim()),
        synced: lyrics?.synced,
      };
    }
    if (
      current(held) &&
      held.references.includes(reference) &&
      library.sessionFor(reference) === owner &&
      latest.get(reference) === ticket
    ) {
      const verified = timing;
      remember?.(verified);
      setState((previous) => {
        const entries =
          previous?.held === held
            ? previous.entries
            : new Map<string, { available: boolean; synced: boolean | undefined }>();
        entries.set(reference, verified);
        return { held, entries, error: previous?.held === held ? previous.error : "" };
      });
    }
    return timing.available;
  }
  const trigger = createMemo(
    () => {
      const held = identity();
      const completed = new Map<string, number>();
      const references = new Set(held.references);
      for (const job of library.jobs()) {
        const reference = job.release ?? job.reference;
        if (
          job.kind === "lyrics" &&
          job.status === "completed" &&
          reference &&
          references.has(reference) &&
          (job.source ?? "server") === referenceSource(reference)
        )
          completed.set(reference, Math.max(completed.get(reference) ?? 0, job.task_id));
      }
      const revision = JSON.stringify([...completed].sort(([a], [b]) => a.localeCompare(b)));
      return { held, completed, revision };
    },
    undefined,
    { equals: (a, b) => a.held === b.held && a.revision === b.revision },
  );
  let observed: { held: Identity; completed: Map<string, number> } | undefined;
  const [result, { refetch }] = createResource(
    () =>
      trigger().held.references.length && trigger().held.owners.every(Boolean) ? trigger() : false,
    async ({ held, completed }, { refetching }) => {
      const epoch = ++generation;
      const currentFetch = () => current(held) && epoch === generation;
      const prior = state();
      const references = held.references.filter(
        (reference) =>
          refetching === "queue-opened" ||
          prior?.held !== held ||
          !prior.entries.has(reference) ||
          (completed.has(reference) &&
            (observed?.held !== held ||
              observed.completed.get(reference) !== completed.get(reference))),
      );
      const seen =
        observed?.held === held ? new Map(observed.completed) : new Map<string, number>();
      observed = { held, completed: seen };
      if (currentFetch())
        setState((previous) => ({
          held,
          entries: previous?.held === held ? previous.entries : new Map(),
          error: "",
        }));
      for (const reference of references) {
        if (!currentFetch()) break;
        try {
          await read(reference, library.sessionFor(reference));
          const version = completed.get(reference);
          if (currentFetch() && version !== undefined) seen.set(reference, version);
        } catch (failure) {
          if (currentFetch())
            setState((previous) => ({
              held,
              entries: previous?.held === held ? previous.entries : new Map(),
              error: String(failure),
            }));
        }
      }
    },
  );
  const retained = () => {
    const value = state(),
      held = identity();
    return current(held) && value?.held === held && (value.entries.size > 0 || value.error)
      ? {
          complete:
            value.entries.size === held.references.length &&
            [...value.entries.values()].every((entry) => entry.available),
          error: value.error,
        }
      : undefined;
  };
  function entry(reference: string) {
    const held = identity(),
      value = state();
    if (!current(held) || !held.references.includes(reference)) return;
    return (
      library.timing?.current(reference, library.sessionFor(reference)) ??
      (value?.held === held ? value.entries.get(reference) : undefined)
    );
  }
  return {
    read,
    available: (reference: string) => entry(reference)?.available,
    synced: (reference: string) => entry(reference)?.synced,
    retained,
    loading: () => current(identity()) && result.loading,
    refresh: () => void refetch(),
    revalidate: () => {
      if (!result.loading) void refetch("queue-opened");
    },
  };
}
