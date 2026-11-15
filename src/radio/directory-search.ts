import { batch, createSignal, onCleanup } from "solid-js";
import { t } from "../i18n";
import { parseStations, type Station } from "./directory";
import type { RadioCriteria } from "./search";
/** One already-validated public page retained in process memory, without owner data or media URLs. */
export interface DirectorySnapshot {
  criteria: RadioCriteria;
  stations: readonly Station[];
  more: boolean;
  offset: number;
  selected: number;
  loaded: boolean;
  error: string;
  interruptedOffset?: number;
  failedOffset?: number;
}
interface SearchRequest {
  criteria: RadioCriteria;
  offset: number;
  epoch: number;
}
/** Account-independent searches serialize provider reads and keep only the latest submitted criteria.
 * A fresh selection immediately clears unrelated results; pagination failures retain the same selection.
 * Queued requests capture their submitted fields, and disposal permanently refuses new provider reads.
 */
export function createDirectorySearch(
  draft: () => RadioCriteria,
  fetch: (criteria: RadioCriteria, offset: number) => Promise<unknown>,
  completed: () => void,
  remember: (country: string) => void,
  retained?: DirectorySnapshot,
) {
  const [stations, setStations] = createSignal<Station[]>([...(retained?.stations ?? [])]),
    [more, setMore] = createSignal(retained?.more ?? false),
    [offset, setOffset] = createSignal(retained?.offset ?? 0),
    [selected, setSelected] = createSignal(retained?.selected ?? 0),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(retained?.error ?? ""),
    [failedOffset, setFailedOffset] = createSignal(retained?.failedOffset),
    [loaded, setLoaded] = createSignal(retained?.loaded ?? false);
  let criteria: RadioCriteria = {
      ...(retained?.criteria ?? { name: "", country: "", tag: "", secureOnly: true }),
    },
    alive = true,
    active: SearchRequest | undefined,
    pending: SearchRequest | undefined,
    interruptedOffset = retained?.interruptedOffset,
    searchEpoch = 0;
  function unfinishedPage() {
    const request = pending ?? active;
    return request?.epoch === searchEpoch ? request.offset : interruptedOffset;
  }
  onCleanup(() => {
    interruptedOffset = unfinishedPage();
    alive = false;
    searchEpoch++;
    pending = undefined;
  });
  function resetRows() {
    batch(() => {
      setStations([]);
      setLoaded(false);
      setMore(false);
      setOffset(0);
      setSelected(0);
      setError("");
      setFailedOffset(undefined);
    });
  }
  async function run(request: SearchRequest) {
    if (!alive || request.epoch !== searchEpoch) return;
    active = request;
    batch(() => {
      setBusy(true);
      setError("");
      setFailedOffset(undefined);
    });
    try {
      const raw = await fetch(request.criteria, request.offset);
      if (!alive || request.epoch !== searchEpoch) return;
      const response = parseStations(raw);
      if (!response.stations.length && request.offset > offset() && loaded()) {
        setMore(false);
        return;
      }
      batch(() => {
        setStations(response.stations);
        setMore(response.more);
        setOffset(request.offset);
        setSelected(0);
        setLoaded(true);
      });
      completed();
    } catch (failure) {
      if (alive && request.epoch === searchEpoch)
        batch(() => {
          setFailedOffset(request.offset);
          setError(failure instanceof Error ? failure.message : t("Annuaire radio indisponible."));
        });
    } finally {
      if (alive) {
        active = undefined;
        const next = pending;
        pending = undefined;
        if (next) void run(next);
        else setBusy(false);
      }
    }
  }
  async function search(page = 0, fresh = false, persist = true) {
    if (!alive || (busy() && !fresh)) return;
    if (fresh) {
      const submission = { ...draft() };
      if (persist) remember(submission.country);
      const scheduled = pending ?? active;
      if (
        scheduled?.epoch === searchEpoch &&
        scheduled.offset === page &&
        scheduled.criteria.name === submission.name &&
        scheduled.criteria.country === submission.country &&
        scheduled.criteria.tag === submission.tag &&
        scheduled.criteria.secureOnly === submission.secureOnly
      )
        return;
      searchEpoch++;
      criteria = submission;
      resetRows();
    }
    interruptedOffset = undefined;
    const request = { criteria: { ...criteria }, offset: page, epoch: searchEpoch };
    if (busy()) {
      pending = request;
      return;
    }
    await run(request);
  }
  return {
    snapshot(): DirectorySnapshot {
      const interrupted = unfinishedPage(),
        failed = failedOffset();
      return {
        criteria: { ...criteria },
        stations: [...stations()],
        more: more(),
        offset: offset(),
        selected: selected(),
        loaded: loaded(),
        error: error(),
        ...(interrupted !== undefined ? { interruptedOffset: interrupted } : {}),
        ...(failed !== undefined ? { failedOffset: failed } : {}),
      };
    },
    stations,
    more,
    offset,
    selected,
    busy,
    error,
    loaded,
    search,
    resume() {
      if (busy() || failedOffset() !== undefined) return;
      if (interruptedOffset !== undefined) return search(interruptedOffset);
      if (!loaded()) return search(0, !retained, false);
    },
    canRetry: () => failedOffset() !== undefined && !busy(),
    retry() {
      const failed = failedOffset();
      if (failed !== undefined) return search(failed);
    },
    setSelected,
    clearError: () => setError(""),
    clear: () => {
      searchEpoch++;
      pending = undefined;
      interruptedOffset = undefined;
      resetRows();
    },
  };
}
