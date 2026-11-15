import { createMemo, createSignal, onCleanup } from "solid-js";
import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { referenceSource } from "./sources";
import type { createLyricsTiming } from "./lyrics-timing";
import { createQueueLyricAvailability } from "./queue-lyrics-availability";
import { acquireQueueLyrics } from "./queue-lyrics";
import { lyricsResult, trackLyricsJob, type LyricsVersion } from "./lyrics-versions";
import type { AccountSession } from "./server";
import type { createJobs, Job } from "./jobs";
/** The library owns downloads; closing a drawer never cancels the captured authenticated batch.
 * Retained availability and title-bearing feedback are visible only to their captured owners.
 */
export function createQueueLyrics(library: {
  timing?: ReturnType<typeof createLyricsTiming>;
  queue: () => readonly { reference: string; title: string }[];
  sessionFor: (reference: string) => AccountSession | undefined;
  tasks: Pick<ReturnType<typeof createJobs>, "start" | "jobs"> &
    Partial<Pick<ReturnType<typeof createJobs>, "cancel" | "chooseLyrics">>;
}) {
  const [busy, setBusy] = createSignal(false),
    [message, setMessage] = createSignal(""),
    [failed, setFailed] = createSignal(false),
    [feedbackOwners, setFeedbackOwners] =
      createSignal<ReadonlyMap<string, AccountSession | undefined>>();
  // This memo tracks captured accounts, not queue edits: closing/reordering the queue
  // must not cancel downloads, but an account round trip must retire their feedback.
  const ownerScope = createMemo(() => ({
    sessions: [...(feedbackOwners()?.keys() ?? [])].map((reference) =>
      library.sessionFor(reference),
    ),
  }));
  const [feedbackScope, setFeedbackScope] = createSignal<ReturnType<typeof ownerScope>>();
  let disposed = false,
    cancelled = false,
    activeTask: { id: number; reference: string; owner: AccountSession | undefined } | undefined;
  onCleanup(() => {
    disposed = true;
    cancelled = true;
  });
  const eligible = (reference?: string) =>
    library.queue().length > 0 &&
    (reference === undefined || library.queue().some((row) => row.reference === reference)) &&
    library
      .queue()
      .filter((row) => reference === undefined || row.reference === reference)
      .every((r) => {
        const s = library.sessionFor(r.reference);
        return s?.account.role === "admin";
      });
  const availability = createQueueLyricAvailability({ ...library, jobs: library.tasks.jobs });
  const [acquiring, setAcquiring] = createSignal("");
  const [individual, setIndividual] = createSignal<string>();
  const feedbackCurrent = () => {
    const owners = feedbackOwners();
    return (
      !disposed &&
      feedbackScope() === ownerScope() &&
      !!owners &&
      [...owners].every(
        ([reference, owner]) => owner !== undefined && owner === library.sessionFor(reference),
      )
    );
  };
  const versionLists = new WeakMap<Job, readonly LyricsVersion[]>();
  function versions(reference: string) {
    if (library.sessionFor(reference)?.account.role !== "admin") return;
    const task = trackLyricsJob(library.tasks.jobs(), reference);
    if (!task) return;
    const retained = versionLists.get(task);
    if (retained) return retained;
    const result = lyricsResult(task);
    if (result?.status !== "choose") return;
    versionLists.set(task, result.versions);
    return result.versions;
  }
  async function acquire(reference?: string, candidate?: number) {
    if (busy() || !eligible(reference)) return;
    const choose = library.tasks.chooseLyrics;
    if (
      candidate !== undefined &&
      (!choose || !reference || !versions(reference)?.some((row) => row.id === candidate))
    )
      return;
    setIndividual(reference);
    setBusy(true);
    setFailed(false);
    setMessage("");
    cancelled = false;
    const titles = new Map(library.queue().map((row) => [row.reference, row.title]));
    const references = library
        .queue()
        .filter((row) => reference === undefined || row.reference === reference)
        .map((r) => r.reference),
      owners = new Map(references.map((r) => [r, library.sessionFor(r)]));
    setFeedbackOwners(owners);
    const heldScope = ownerScope();
    setFeedbackScope(heldScope);
    const current = () =>
      !disposed &&
      !cancelled &&
      heldScope === ownerScope() &&
      references.every((r) => owners.get(r) === library.sessionFor(r));
    try {
      for (const source of new Set(references.map(referenceSource))) {
        if (!current()) return;
        const info = await requestAede<{ capabilities: string[] }>(
          "/api/v1/status",
          {},
          "GET",
          null,
          source,
        );
        if (!current()) return;
        if (
          !info.capabilities.includes("fetch_track_lyrics") ||
          (candidate !== undefined && !info.capabilities.includes("lyrics_versions"))
        )
          throw new Error(t("Mettez à jour puis redémarrez Aède pour télécharger les paroles."));
      }
      const failures: string[] = [];
      let choices = 0;
      let missing = 0;
      const result = await acquireQueueLyrics(references, {
        current,
        available: (reference) => {
          if (candidate === undefined && versions(reference)) {
            choices++;
            return Promise.resolve(true);
          }
          return availability.read(reference, owners.get(reference));
        },
        acquire: async (reference) => {
          if (!current()) return;
          setAcquiring(reference);
          const id =
            candidate !== undefined && choose
              ? await choose(reference, candidate)
              : await library.tasks.start("lyrics", reference, false);
          activeTask = { id, reference, owner: owners.get(reference) };
          if (!current()) {
            if (cancelled && !disposed) await cancel();
            return;
          }
          const deadline = Date.now() + 300000;
          while (current()) {
            const job = library.tasks
              .jobs()
              .find((r) => r.task_id === id && r.source === referenceSource(reference));
            if (job?.status === "completed" && (!job.result || job.result.exit_code === 0)) {
              activeTask = undefined;
              const verdict = lyricsResult(job);
              if (verdict?.status === "choose") choices++;
              else if (!(await availability.read(reference, owners.get(reference)))) missing++;
              return;
            }
            if (
              job?.tracking_error ||
              ["failed", "cancelled"].includes(job?.status ?? "") ||
              (job?.status === "completed" && job.result?.exit_code !== 0) ||
              Date.now() > deadline
            ) {
              activeTask = undefined;
              throw new Error(
                job?.tracking_error ||
                  job?.error?.message ||
                  job?.result?.stderr.trim().slice(0, 800) ||
                  t("Téléchargement des paroles interrompu."),
              );
            }
            await new Promise<void>((resolve) => setTimeout(resolve, 300));
          }
        },
        failure: (reference, reason) => {
          if (failures.length < 3)
            failures.push(`${titles.get(reference) ?? reference} : ${reason.slice(0, 800)}`);
        },
        progress: (value) => {
          if (current())
            setMessage(
              [
                t(
                  "Paroles · {0}/{1} · {2} indisponibles",
                  value.done,
                  value.total,
                  value.failed + missing,
                ),
                ...(choices === 0
                  ? []
                  : [
                      choices === 1
                        ? t("1 piste avec une version à choisir")
                        : t("{0} pistes avec une version à choisir", choices),
                    ]),
                ...failures,
              ].join("\n"),
            );
        },
      });
      if (current()) {
        setFailed(result.failed > 0);
        availability.refresh();
      }
    } catch (error) {
      if (current()) {
        setFailed(true);
        setMessage(String(error));
      }
    } finally {
      if (!disposed) {
        setBusy(false);
        setAcquiring("");
        activeTask = undefined;
      }
    }
  }
  async function cancel() {
    cancelled = true;
    const task = activeTask,
      heldScope = feedbackScope();
    activeTask = undefined;
    if (!task || disposed || !task.owner || task.owner !== library.sessionFor(task.reference))
      return;
    try {
      await library.tasks.cancel?.(task.id, referenceSource(task.reference));
    } catch (failure) {
      if (heldScope === feedbackScope() && feedbackCurrent()) {
        setFailed(true);
        setMessage(String(failure));
      }
    }
  }
  return {
    busy,
    bulkOperation: () => feedbackCurrent() && individual() === undefined,
    bulkBusy: () => feedbackCurrent() && busy() && individual() === undefined,
    trackBusy: (reference: string) =>
      feedbackCurrent() &&
      busy() &&
      (individual() === reference || (individual() === undefined && acquiring() === reference)),
    message: () => (feedbackCurrent() ? message() : ""),
    failed: () => feedbackCurrent() && failed(),
    eligible,
    available: availability.available,
    synced: availability.synced,
    versions,
    acquiring: () => (feedbackCurrent() ? acquiring() : ""),
    retained: availability.retained,
    retainedLoading: availability.loading,
    revalidate: availability.revalidate,
    acquire,
    cancel,
    clear: () => setMessage(""),
  };
}
