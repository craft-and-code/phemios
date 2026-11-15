import { shuffleQueueTail } from "./queue-order";
import { batch, createEffect, createMemo, createSignal, onCleanup, untrack } from "solid-js";
import { t } from "../i18n";
import { parseRetainedStation } from "../radio/favourites";
import type { Station } from "../radio/directory";
import type { createRadioPlayback } from "../radio/playback";
import type { createPlayback } from "./playback";
import type { PlayableSelection } from "./playback-selection";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";
import { createQueueResume } from "./queue-resume";
import { playbackControl } from "../platform/desktop";
type Music = ReturnType<typeof createPlayback>;
type Row = PlayableSelection & { index: number };
/** Only source boundaries are orchestrated here; music decoding, DSP and gapless runs stay native. */
export function createMixedQueue(
  music: Music,
  options: {
    radio: () => ReturnType<typeof createRadioPlayback>;
    source: () => SourceId;
    session: (reference: string) => AccountSession | undefined;
    scope: (source: SourceId) => string | undefined;
  },
) {
  const [rows, setRows] = createSignal<Row[]>([]),
    [cursor, setCursor] = createSignal(0),
    [pending, setPending] = createSignal(false),
    [error, setError] = createSignal(""),
    [repeat, setRepeat] = createSignal<"off" | "one" | "all">("off"),
    [shuffled, setShuffled] = createSignal(false),
    [revision, setRevision] = createSignal(0),
    [radioSlot, setRadioSlot] = createSignal(false),
    [suspended, setSuspended] = createSignal(false),
    [restored, setRestored] = createSignal(false),
    [restoredPosition, setRestoredPosition] = createSignal(0),
    [restoredDuration, setRestoredDuration] = createSignal<number | null>(null),
    [preparedPreview, setPreparedPreview] = createSignal<number>();
  let epoch = 0,
    internalMusic = false,
    segment: number[] = [],
    segmentQueue = -1,
    observedQueue = -1,
    handledEnd = -1,
    nextId = 0,
    owner: { reference: string; session: AccountSession | undefined } | undefined;
  const active = () => rows().length > 0;
  const queue = createMemo(() => (active() ? rows() : music.queue()));
  const currentId = () =>
    !restored() && !suspended() && !radioSlot() && segmentQueue === music.state().queue_id
      ? (segment[music.state().index] ?? cursor())
      : cursor();
  const state = createMemo(() => {
    const native = music.state();
    if (!active()) return native;
    const id = currentId(),
      row = rows().find((row) => row.index === id),
      radio = options.radio();
    return {
      ...native,
      index: id,
      reference: row?.reference ?? "",
      total: nextId,
      queue_id: revision(),
      queue: rows().map((row) => row.index),
      repeat: repeat(),
      shuffled: shuffled(),
      ...(suspended() &&
      (row?.reference !== native.reference ||
        segmentQueue !== native.queue_id ||
        segment[native.index] !== id)
        ? { position_ms: 0, duration_ms: null }
        : {}),
      ...(restored()
        ? {
            status: "idle" as const,
            position_ms: restoredPosition(),
            duration_ms: restoredDuration(),
          }
        : {}),
      ...(radioSlot() && !restored()
        ? {
            status: radio.status() === "idle" ? ("idle" as const) : radio.status(),
            position_ms: 0,
            duration_ms: null,
            history_confirmed: false,
            dsp_processing_active: false,
            dsp_feedback: null,
            playback_evidence: null,
            level: 0,
            levels: [0, 0, 0, 0],
          }
        : {}),
    };
  });
  let restoredVisit: { index: number; positionMs: number; durationMs: number | null } | undefined;
  function captureOwner() {
    const reference =
      rows().find((row) => !row.radio)?.reference ??
      rows()[0]?.reference ??
      `track:@phemios/${options.source()}/queue`;
    owner = { reference, session: options.session(reference) };
  }
  const owns = () => !owner || options.session(owner.reference) === owner.session;
  function retire(clear = true) {
    setSuspended(false);
    if (!active() && !owner) return;
    if (clear) persistence.clear();
    epoch++;
    setRows([]);
    setRadioSlot(false);
    setRestored(false);
    restoredVisit = undefined;
    owner = undefined;
    segment = [];
    segmentQueue = -1;
    setPending(false);
    setError("");
  }
  async function begin(id: number, positionMs = 0, candidate = rows(), fadeIn = false) {
    if (!active() || pending() || !owns()) return false;
    const offset = candidate.findIndex((row) => row.index === id);
    if (offset < 0) return false;
    const held = ++epoch,
      row = candidate[offset]!;
    const current = () => held === epoch && owns();
    setPending(true);
    setError("");
    try {
      if (row.radio) {
        const radio = options.radio();
        await radio.start(
          row.radio,
          {
            source: referenceSource(row.reference),
            current,
            resume: () => begin(id),
          },
          ...(fadeIn ? ([true] as const) : []),
        );
        if (!current()) return false;
        if (radio.status() === "error") throw Error(radio.error());
        if (!["playing", "connecting"].includes(radio.status())) return false;
      } else {
        options.radio().stop();
        const run: Row[] = [];
        for (const entry of candidate.slice(offset)) {
          if (entry.radio) break;
          run.push(entry);
        }
        internalMusic = true;
        await music.startPreparedSelection(run, positionMs, ...(fadeIn ? ([true] as const) : []));
        if (!current()) return false;
        if (music.state().reference !== row.reference || music.state().status === "error")
          throw Error(music.error() || t("Lecture indisponible."));
        segment = run.map((entry) => entry.index);
        segmentQueue = music.state().queue_id;
      }
      restoredVisit = undefined;
      batch(() => {
        setRows(candidate);
        setCursor(id);
        setRestored(false);
        setSuspended(false);
        setRadioSlot(!!row.radio);
      });
      return true;
    } catch (failure) {
      if (current()) setError(String(failure));
      return false;
    } finally {
      internalMusic = false;
      if (held === epoch) setPending(false);
    }
  }
  function releaseRadioSlot() {
    if (radioSlot() && !restored() && !suspended()) options.radio().stop();
  }
  async function advance(delta: number, automatic = false) {
    const index = rows().findIndex((row) => row.index === currentId());
    let next = index + delta;
    if (automatic && repeat() === "one") next = index;
    if (next >= rows().length && repeat() === "all") next = 0;
    if (next < 0 || next >= rows().length) {
      if (!automatic && delta > 0) {
        if (radioSlot()) options.radio().stop();
        else await music.action("stop");
      }
      return;
    }
    const row = rows()[next]!;
    if (!automatic && (restored() || !["playing", "connecting"].includes(state().status))) {
      const resume = restoredVisit?.index === row.index ? restoredVisit : undefined;
      setRestoredPosition(resume?.positionMs ?? 0);
      setRestoredDuration(resume ? resume.durationMs : (row.durationMs ?? null));
      batch(() => {
        releaseRadioSlot();
        setCursor(row.index);
        setRadioSlot(!!row.radio);
        setRestored(true);
      });
      return;
    }
    await begin(row.index);
  }
  function promoteMusic() {
    const base = music.queue();
    nextId = Math.max(0, ...base.map((row) => row.index + 1));
    segment = [];
    for (const row of base) segment[row.index] = row.index;
    const native = music.state();
    segmentQueue = native.queue_id;
    const prepared =
      native.status === "idle" &&
      base.some((row) => row.index === native.index && row.reference === native.reference);
    if (prepared)
      restoredVisit = {
        index: native.index,
        positionMs: native.position_ms,
        durationMs: native.duration_ms,
      };
    batch(() => {
      setCursor(native.index);
      setRows([...base]);
      setRepeat(native.repeat);
      setShuffled(native.shuffled);
      if (prepared) {
        setRestoredPosition(native.position_ms);
        setRestoredDuration(native.duration_ms);
        setRestored(true);
      }
      setRevision((n) => n + 1);
    });
    captureOwner();
  }
  function appendTracks(added: PlayableSelection[]) {
    const promoting = !active() && added.some((row) => row.radio);
    if (!active() && !promoting) return;
    const end = promoting ? Math.max(0, ...music.queue().map((row) => row.index + 1)) : nextId;
    if (
      music.isCd() ||
      music.device() === "@hqplayer" ||
      pending() ||
      end + added.length > 4096 ||
      !owns()
    )
      throw Error(t("Liste de lecture indisponible ou trop volumineuse."));
    if (promoting) promoteMusic();
    setRows([...rows(), ...added.map((row) => ({ ...row, index: nextId++ }))]);
    captureOwner();
    return promoting
      ? playbackControl("repeat", repeat() === "one" ? "one" : "off").then(() => added.length)
      : added.length;
  }
  async function appendRadio(raw: Station) {
    if (music.isCd() || music.device() === "@hqplayer" || pending() || music.busy()) {
      setError(t("Cette file ne peut pas recevoir de radio."));
      return 0;
    }
    setError("");
    try {
      const station = parseRetainedStation(raw);
      if (!active()) promoteMusic();
      if (nextId >= 4096) throw Error(t("Sélection limitée à 4096 pistes."));
      const source = referenceSource(
        rows()[0]?.reference ?? `track:@phemios/${options.source()}/queue`,
      );
      setRows([
        ...rows(),
        {
          radio: station,
          reference: `radio:@phemios/${source}/${station.uuid}`,
          title: station.name,
          artist: t("Radio en direct"),
          album: null,
          number: 1,
          albumTotal: 1,
          index: nextId++,
        },
      ]);
      captureOwner();
      // Existing native music keeps its current stream; only the next source boundary changes.
      await playbackControl("repeat", repeat() === "one" ? "one" : "off");
      return 1;
    } catch (failure) {
      setError(String(failure));
      return 0;
    }
  }
  async function action(command: string, value: unknown = null): ReturnType<Music["action"]> {
    if (!active()) return music.action(command, value);
    if (pending()) return;
    if (command === "next" || command === "previous") {
      await advance(command === "next" ? 1 : -1);
      return true;
    }
    if (command === "jump" && typeof value === "number") return begin(value);
    if (command === "shuffle" && typeof value === "boolean") {
      const held = revision();
      const result = await action("queue", {
        queue_id: held,
        order: shuffleQueueTail(
          rows().map((row) => row.index),
          currentId(),
          value,
        ),
      });
      if (result && active() && revision() === held) setShuffled(value);
      return result;
    }
    if (command === "queue") {
      const edit = value as { queue_id: number; order: number[] };
      const ordered = rows();
      if (
        edit?.queue_id !== revision() ||
        !Array.isArray(edit.order) ||
        edit.order.length !== ordered.length ||
        new Set(edit.order).size !== ordered.length ||
        edit.order.some((id) => !ordered.some((row) => row.index === id))
      ) {
        setError(t("File de lecture invalide."));
        return;
      }
      const current = currentId(),
        position = state().position_ms;
      const next = edit.order.map((id) => ordered.find((row) => row.index === id)!);
      const pendingMusic = next.slice(next.findIndex((row) => row.index === current));
      const boundary = pendingMusic.findIndex((row) => !!row.radio);
      const nextRun = pendingMusic
        .slice(0, boundary < 0 ? undefined : boundary)
        .map((row) => row.index);
      const nativeRun = music
        .state()
        .queue.slice(music.state().queue.indexOf(music.state().index))
        .map((id) => segment[id]);
      setRows(next);
      setShuffled(false);
      if (
        !restored() &&
        !suspended() &&
        !radioSlot() &&
        (nextRun.length !== nativeRun.length || nextRun.some((id, i) => id !== nativeRun[i]))
      ) {
        if (["playing", "connecting"].includes(state().status)) await begin(current, position);
        else {
          setCursor(current);
          setSuspended(true);
        }
      }
      return true;
    }
    if (command === "repeat" && ["off", "one", "all"].includes(String(value))) {
      const applied = await music.action(command, value);
      if (applied) {
        setRepeat(value as "off" | "one" | "all");
        await playbackControl("repeat", repeat() === "one" ? "one" : "off");
      }
      return applied;
    }
    if (command === "stop" && !radioSlot()) {
      const snapshot = {
          ...state(),
          position_ms:
            restored() || suspended()
              ? state().position_ms
              : (music.committedSeekPosition?.() ?? state().position_ms),
        },
        held = epoch,
        nativeQueue = music.state().queue_id,
        // The native retained queue compacts removed occurrences on Stop.
        segmentSlots =
          !restored() && !suspended() && segmentQueue === nativeQueue
            ? music
                .queue()
                .map((row) => row.index)
                .sort((a, b) => a - b)
            : [];
      const stopped = await music.action("stop");
      if (stopped && held === epoch && owns()) {
        const final = music.state(),
          slot = segmentSlots[final.index],
          id = slot === undefined ? undefined : segment[slot],
          row = rows().find((row) => row.index === id),
          cursor =
            final.status === "idle" &&
            final.queue_id === nativeQueue + 1 &&
            row?.reference === final.reference
              ? { ...final, index: row.index }
              : snapshot;
        restoredVisit = {
          index: cursor.index,
          positionMs: cursor.position_ms,
          durationMs: cursor.duration_ms,
        };
        batch(() => {
          setCursor(cursor.index);
          setRestoredPosition(cursor.position_ms);
          setRestoredDuration(cursor.duration_ms);
          setRestored(true);
        });
      }
      return stopped;
    }
    if (command === "resume" && (restored() || suspended() || radioSlot()))
      return begin(currentId(), state().position_ms);
    if (radioSlot()) {
      if (command === "seek") return;
      if (command === "pause") options.radio().pause();
      else if (command === "stop") options.radio().stop();
      else return music.action(command, value);
      return true;
    }
    if (command === "resume") {
      internalMusic = true;
      setSuspended(false);
    }
    try {
      return await music.action(command, value);
    } finally {
      internalMusic = false;
    }
  }
  createEffect(() => {
    const native = music.state(),
      enabled = active(),
      waiting = pending(),
      radio = radioSlot(),
      reloaded = restored(),
      interrupted = suspended();
    if (enabled && owner && options.session(owner.reference) !== owner.session) {
      untrack(() => retire(false));
      return;
    }
    if (
      enabled &&
      !radio &&
      !reloaded &&
      ["playing", "connecting"].includes(native.status) &&
      native.queue_id === segmentQueue
    )
      observedQueue = segmentQueue;
    if (
      enabled &&
      !waiting &&
      !radio &&
      !reloaded &&
      !interrupted &&
      native.status === "ended" &&
      native.queue_id === segmentQueue &&
      observedQueue === segmentQueue &&
      handledEnd !== segmentQueue
    ) {
      handledEnd = segmentQueue;
      untrack(() => {
        void advance(1, true);
      });
    }
  });
  const indexedRows = createMemo(() => {
    const slots: Row[] = [];
    for (const row of rows()) slots[row.index] = row;
    return slots;
  });
  const persistence = createQueueResume({
    namespace: "mixed-radio-v1",
    session: (source) => options.session(`track:@phemios/${source}/queue`),
    scope: options.scope,
    rows: indexedRows,
    order: () => rows().map((row) => row.index),
    state: () => {
      const value = state();
      return !restored() && !suspended() && !radioSlot()
        ? { ...value, position_ms: music.committedSeekPosition?.() ?? value.position_ms }
        : value;
    },
    failure: (failure) => setError(String(failure)),
    restore: (saved) => {
      if (active() || music.busy()) return;
      restoredVisit = {
        index: saved.index,
        positionMs: saved.positionMs,
        durationMs: saved.durationMs,
      };
      setRows(saved.order.map((id) => ({ ...saved.rows[id]!, index: id })));
      nextId = saved.rows.length;
      setCursor(saved.index);
      setRepeat(saved.repeat);
      setShuffled(saved.shuffled);
      setRestored(true);
      setRadioSlot(!!saved.rows[saved.index]?.radio);
      setRestoredPosition(saved.positionMs);
      setRestoredDuration(saved.durationMs);
      captureOwner();
      setRevision((n) => n + 1);
    },
  });
  onCleanup(() => {
    epoch++;
    persistence.flush();
  });
  async function clearQueue() {
    if (!active()) return music.clearQueue();
    if (pending() || music.busy() || !owns()) return false;
    const held = epoch;
    setPending(true);
    try {
      if (radioSlot() && !suspended()) options.radio().stop();
      const cleared = !music.queue().length || (await music.clearQueue());
      if (held !== epoch || !cleared) return false;
      retire();
      return true;
    } finally {
      if (held === epoch) setPending(false);
    }
  }
  async function startMixedSelection(input: PlayableSelection[], index: number, fadeIn = false) {
    if (
      pending() ||
      music.isCd() ||
      music.device() === "@hqplayer" ||
      !input.length ||
      !Number.isSafeInteger(index) ||
      index < 0 ||
      index >= input.length ||
      input.length > 4096
    )
      throw Error(t("Lecture indisponible."));
    const source = referenceSource(input[0]!.reference);
    if (input.some((row) => referenceSource(row.reference) !== source))
      throw Error(t("Origines de collection incompatibles."));
    retire();
    nextId = input.length;
    setRows(input.map((row, id) => ({ ...row, index: id })));
    setCursor(index);
    captureOwner();
    setRevision((n) => n + 1);
    await begin(index, 0, rows(), fadeIn);
    if (error()) throw Error(error());
  }
  return {
    ...music,
    startMixedSelection,
    queue,
    state,
    nativeState: music.state,
    appendRadio,
    activeMixedQueue: active,
    mixedQueueError: error,
    flushMixedQueue: persistence.flush,
    beforeMusicStart: () => {
      if (internalMusic) {
        internalMusic = false;
        return;
      }
      retire();
    },
    beforeRadioStart: () => {
      setCursor(currentId());
      setSuspended(true);
    },
    suspendMixedQueue: () => {
      setCursor(currentId());
      setSuspended(true);
    },
    radioQueueActive: () => active() && radioSlot() && !suspended(),
    deferAppend: appendTracks,
    repeatOverride: () =>
      active() ? (repeat() === "one" ? ("one" as const) : ("off" as const)) : undefined,
    busy: () => pending() || music.busy(),
    error: () => error() || music.error(),
    canStart: (reference?: string) =>
      reference?.startsWith("radio:") ? active() && owns() : music.canStart(reference),
    current: () => (active() ? rows().find((row) => row.index === currentId()) : music.current()),
    playQueueOccurrence: async (id: number) => {
      if (active()) await begin(id, restored() && id === cursor() ? restoredPosition() : 0);
      else await music.playQueueOccurrence(id);
    },
    togglePlayback: async () => {
      if (!active()) return music.togglePlayback();
      if (suspended()) return action("resume");
      if (restored() || state().status === "idle" || state().status === "ended")
        await begin(
          !restored() && state().status === "ended" ? rows()[0]!.index : currentId(),
          restored() ? restoredPosition() : 0,
        );
      else
        await action(
          state().status === "playing" || state().status === "connecting" ? "pause" : "resume",
        );
    },
    seek: async (position: number) => {
      if (radioSlot() || pending() || music.busy() || !owns()) return;
      if (active() && (restored() || suspended())) {
        const value = state();
        if (
          !Number.isSafeInteger(position) ||
          position < 0 ||
          position > 31_536_000_000 ||
          (value.duration_ms !== null && position > value.duration_ms)
        )
          return;
        restoredVisit = { index: value.index, positionMs: position, durationMs: value.duration_ms };
        batch(() => {
          setPreparedPreview(undefined);
          setRestoredPosition(position);
          setRestoredDuration(value.duration_ms);
          setRestored(true);
        });
      } else await music.seek(position);
    },
    previewSeek: (position: number) => {
      if (active() && (restored() || suspended()) && !radioSlot()) {
        setPreparedPreview(position);
        return { reference: state().reference, position };
      }
      return radioSlot()
        ? { reference: state().reference, position: 0 }
        : music.previewSeek(position);
    },
    clearSeekPreview: () => {
      setPreparedPreview(undefined);
      music.clearSeekPreview?.();
      return undefined;
    },
    seekPosition: () =>
      active() && (restored() || suspended() || radioSlot())
        ? (preparedPreview() ?? state().position_ms)
        : music.seekPosition(),
    reset: () => {
      retire(false);
      music.reset();
    },
    canStep: (direction: -1 | 1) => {
      if (!active()) return music.canStep(direction);
      if (pending() || music.busy() || !owns()) return false;
      const at = rows().findIndex((row) => row.index === currentId());
      return at >= 0 && (direction < 0 ? at > 0 : at + 1 < rows().length || repeat() === "all");
    },
    canTogglePlayback: () => (active() ? !pending() && owns() : music.canTogglePlayback()),
    action,
    clearQueue,
    removeOccurrence: async (id: number): Promise<boolean> => {
      if (!active()) return music.removeOccurrence(id);
      if (pending()) return false;
      const at = rows().findIndex((row) => row.index === id);
      if (at < 0) return false;
      const current = currentId(),
        wasRadio = radioSlot(),
        defer = suspended() || restored() || !["playing", "connecting"].includes(state().status);
      const remaining = rows().filter((row) => row.index !== id);
      if (!remaining.length) return clearQueue();
      if (id !== current && !wasRadio && !restored() && !suspended()) {
        const nativeIndex = segment.indexOf(id),
          held = epoch;
        if (nativeIndex >= 0 && music.state().queue.includes(nativeIndex)) {
          if (!(await music.removeOccurrence(nativeIndex)) || epoch !== held) return false;
        }
      }
      const next = remaining[Math.min(at, remaining.length - 1)]!;
      if (id === current && !defer) return begin(next.index, 0, remaining);
      if (id === current) {
        setRestoredPosition(0);
        setRestoredDuration(null);
      }
      batch(() => {
        setRows(remaining);
        if (id === current) {
          releaseRadioSlot();
          setCursor(next.index);
          setRadioSlot(!!next.radio);
          setSuspended(true);
        }
      });
      return true;
    },
    retireMixedQueue: retire,
  };
}
