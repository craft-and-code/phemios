import { t } from "../i18n";
import { nativeMessage } from "../i18n/native-message";
import { createEffect, createMemo, createSignal, onCleanup, untrack } from "solid-js";
import { dvdRequest, isNative } from "../platform/desktop";
import type { AccountSession } from "../library/server";
import type { SourceId } from "../library/sources";
import {
  dvdSources,
  type DvdSource,
  dvdSelection,
  parseDvdInput,
  isBluray,
  videoMode,
  type DvdSourceKind,
  type VideoMode,
  type DvdRequest,
  type DvdCommand,
  type DvdSelection,
} from "./model";
/** One account-owned DVD transport, retained across ordinary view navigation. */
export function createDvdPlayback(options: {
  owner: () => AccountSession | undefined;
  source: () => SourceId;
  identity: () => unknown;
  allowed: () => boolean;
  prepare: (current: () => boolean) => Promise<void>;
  device: () => string;
  policy: () => string;
  profile: () => Promise<string>;
  volume: () => Promise<number>;
  revision: () => unknown;
  rememberVolume: (value: number) => void;
  unmutedVolume?: () => number;
  call?: typeof dvdRequest;
}) {
  const call = options.call ?? dvdRequest;
  const [selection, setSelection] = createSignal<DvdSelection>();
  const [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  const [foreground, setForeground] = createSignal(false);
  const [opening, setOpening] = createSignal<DvdSourceKind>();
  // DVD and Blu-ray keep their own choice: one view never lists or starts the other's source.
  const [mode, setMode] = createSignal<VideoMode>("dvd");
  const [offered, setSources] = createSignal<DvdSource[]>([]),
    [chosen, setChosen] = createSignal<Partial<Record<VideoMode, string>>>({});
  const sources = createMemo(() => offered().filter((row) => videoMode(row.kind) === mode()));
  const sourceId = () => chosen()[mode()] ?? "";
  const setSourceId = (id: string) => setChosen((ids) => ({ ...ids, [mode()]: id }));
  let listing = 0;
  async function refreshSources() {
    const request = ++listing;
    try {
      const ticket = capture();
      const raw = await call(ticket.source, ticket.owner, { kind: "sources" });
      if (!ticket.current() || request !== listing) return;
      setSources(dvdSources(raw));
      const rows = sources();
      if (sourceId() && !rows.some((row) => row.id === sourceId())) setSourceId("");
      if (!sourceId() && rows.length) setSourceId((rows.find((row) => row.ready) ?? rows[0])!.id);
    } catch (e) {
      if (!disposed && request === listing && options.allowed()) setError(message(e));
    }
  }
  let openingTicket = 0,
    starts = 0;
  let epoch = 0,
    operation = 0,
    disposed = false,
    polling = false;
  const capture = () => {
    const owner = options.owner(),
      source = options.source(),
      generation = epoch;
    if (!owner || !options.allowed())
      throw Error(t("La lecture DVD est indisponible pour ce compte."));
    return {
      owner,
      source,
      current: () =>
        !disposed &&
        epoch === generation &&
        owner === options.owner() &&
        source === options.source(),
    };
  };
  let held: ReturnType<typeof capture> | undefined;
  let submittedStart: Promise<void> | undefined;
  const pendingStops = new Map<string, ReturnType<typeof capture>>();
  async function retire(token: string, ticket: ReturnType<typeof capture>) {
    pendingStops.set(token, ticket);
    await call(ticket.source, ticket.owner, { kind: "stop", token });
    if (pendingStops.get(token) === ticket) pendingStops.delete(token);
  }
  async function drainStops() {
    // An unconfirmed retirement cannot become permission to open another source on retry.
    for (const [token, ticket] of pendingStops) await retire(token, ticket);
  }

  const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
  let wantedVolume: number | undefined,
    writingVolume = false;
  async function stop() {
    const previous = selection(),
      owner = held;
    starts++;
    openingTicket++;
    setOpening(undefined);
    wantedVolume = undefined;
    epoch++;
    const stopping = ++operation;
    const pending = submittedStart;
    setBusy(!!pending);
    setSelection(undefined);
    setForeground(false);
    held = undefined;
    try {
      if (pending) await pending;
      if (previous && owner) await retire(previous.token, owner);
      await drainStops();
    } finally {
      if (!disposed && operation === stopping) setBusy(false);
    }
  }
  async function run(work: () => Promise<void>) {
    if (busy()) return;
    const run = ++operation;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      if (!disposed && run === operation) setError(message(e));
    } finally {
      if (!disposed && run === operation) setBusy(false);
    }
  }
  async function resumeSelected(
    token: string,
    ticket: ReturnType<typeof capture>,
    attempt: number,
  ) {
    const current = () => ticket.current() && starts === attempt;
    await drainStops();
    if (!current()) return;
    await options.prepare(current);
    if (!current()) return;
    const profile = await options.profile(),
      volume = await options.volume();
    if (!current()) return;
    const pending = (async () => {
      const raw = await call(ticket.source, ticket.owner, {
        kind: "start",
        token,
        device: options.device(),
        policy: options.policy(),
        profile,
        volume,
      });
      if (!current()) {
        await retire(token, ticket);
        return;
      }
      const next = dvdSelection(raw);
      if (!next) throw Error(t("Le lecteur vidéo n’a pas confirmé la lecture."));
      held = ticket;
      setSelection(next);
      setForeground(true);
    })();
    submittedStart = pending;
    try {
      await pending;
    } finally {
      if (submittedStart === pending) submittedStart = undefined;
    }
  }
  const open = (kind: DvdSourceKind) => {
    if (busy()) return Promise.resolve();
    setMode(videoMode(kind));
    const request = ++openingTicket;
    setOpening(kind);
    return run(async () => {
      if (!isNative() && !options.call)
        throw Error(t("La lecture DVD nécessite l’application desktop."));
      const ticket = capture(),
        attempt = ++starts;
      const raw = (await call(ticket.source, ticket.owner, {
        kind: "select",
        source_kind: kind,
      })) as { token?: unknown } | null;
      if (!raw || typeof raw.token !== "string") return;
      if (!ticket.current() || starts !== attempt) {
        await retire(raw.token, ticket);
        return;
      }
      const source = raw as { sourceId?: unknown };
      if (typeof source.sourceId === "string" && /^[a-f0-9]{32}$/.test(source.sourceId))
        setSourceId(source.sourceId);
      await resumeSelected(raw.token, ticket, attempt);
      if (ticket.current() && typeof source.sourceId === "string") void refreshSources();
    }).finally(() => {
      if (openingTicket === request) setOpening(undefined);
    });
  };
  const choose = (id: string) =>
    run(async () => {
      const row = sources().find((row) => row.id === id);
      if (!row) throw Error(t("La sélection du disque a changé."));
      const ticket = capture(),
        attempt = ++starts;
      const previous = selection();
      if (previous && held) await retire(previous.token, held);
      if (!ticket.current() || starts !== attempt) return;
      setSelection(undefined);
      held = undefined;
      setForeground(false);
      setSourceId(id);
      if (!row.ready) return;
      const next = dvdSelection(await call(ticket.source, ticket.owner, { kind: "activate", id }));
      if (!ticket.current() || starts !== attempt) {
        if (next) await retire(next.token, ticket);
        return;
      }
      held = ticket;
      setSelection(next);
    });
  const playSource = async () => {
    if (busy()) return;
    if (!selection() && sourceId()) await choose(sourceId());
    if (selection()) await run(() => resumeSelected(selection()!.token, capture(), ++starts));
  };
  const reading = () =>
    ["playing", "paused", "connecting"].includes(selection()?.media.status ?? "");
  const refreshing = () => busy() && maintenance() === "refresh";
  const [maintenance, setMaintenance] = createSignal<"refresh" | "eject">();
  async function maintain(kind: "refresh" | "eject") {
    if (
      busy() ||
      (kind === "refresh"
        ? reading()
        : ["playing", "connecting"].includes(selection()?.media.status ?? ""))
    )
      return;
    const previous = selection();
    if (kind === "eject" && !previous) return;
    const request = operation + 1;
    setMaintenance(kind);
    try {
      await run(async () => {
        const ticket = capture(),
          attempt = ++starts;
        const raw = await call(
          ticket.source,
          ticket.owner,
          kind === "eject"
            ? { kind, token: previous!.token }
            : { kind, ...(previous ? { token: previous.token } : {}) },
        );
        if (!ticket.current() || starts !== attempt) {
          const retired = kind === "refresh" ? dvdSelection(raw) : undefined;
          if (retired) await retire(retired.token, ticket);
          if (ticket.current() && selection()?.token === previous?.token) {
            setSelection(undefined);
            setForeground(false);
            held = undefined;
          }
          return;
        }
        held = ticket;
        setSelection(kind === "refresh" ? dvdSelection(raw) : undefined);
        if (kind === "eject") {
          setSourceId("");
          await refreshSources();
        }
        setForeground(false);
      });
    } finally {
      if (operation === request) setMaintenance(undefined);
    }
  }
  async function control(command: DvdCommand) {
    const previous = selection(),
      ticket = held;
    if (!previous || !ticket?.current()) return;
    if (previous.media.status === "idle") {
      // A Blu-ray lists its programmes before it opens: choosing one starts it.
      if (!isBluray(previous.media) || command.kind === "pause") return;
      await resumeSelected(previous.token, ticket, ++starts);
      if (selection()?.token === previous.token && selection()?.media.status !== "idle")
        await control(command);
      return;
    }
    const attempt = starts,
      observed = operation;
    const current = () =>
      ticket.current() &&
      starts === attempt &&
      operation === observed &&
      selection()?.token === previous.token;
    const resume = command.kind === "seek" && previous.media.status === "playing";
    if (resume) await control({ kind: "pause" });
    if (!current()) return;
    const raw = await call(ticket.source, ticket.owner, {
      kind: "control",
      token: previous.token,
      command,
    });
    if (!current()) return;
    setSelection(dvdSelection(raw));
    if (resume) await resumeSelected(previous.token, ticket, ++starts);
  }
  // Only the latest input waits while a command runs: held arrows send absolute positions.
  let waiting: { token: string; request: DvdRequest } | undefined;
  /** Perform input from the video window for exactly the disc that is still open. */
  async function perform(raw: unknown) {
    const input = parseDvdInput(raw);
    if (!input || selection()?.token !== input.token || !options.allowed()) return;
    const { request } = input;
    if (request.kind === "volume") return volume(request.value);
    if (busy()) {
      waiting = input;
      return;
    }
    switch (request.kind) {
      case "play":
        // A late second press must not restart audio that is already playing.
        return selection()?.media.status === "playing" ? undefined : resume();
      case "pause":
        return pause();
      default:
        return run(() => control(request));
    }
  }
  createEffect(() => {
    if (busy() || !waiting) return;
    const next = waiting;
    waiting = undefined;
    void untrack(() => perform(next));
  });
  const pause = () =>
    run(async () => {
      starts++;
      await control({ kind: "pause" });
    });
  const resume = () =>
    run(async () => {
      const previous = selection();
      if (previous) await resumeSelected(previous.token, capture(), ++starts);
    });
  async function pauseForHandoff() {
    starts++;
    // An in-flight native Start can still own output until its exact Stop is acknowledged.
    if (submittedStart) await submittedStart;
    await drainStops();
    if (selection() && held?.current()) await control({ kind: "pause" });
    setForeground(false);
  }
  const timer = setInterval(() => {
    const previous = selection(),
      ticket = held;
    if (!previous || !ticket?.current() || polling || busy()) return;
    const observed = operation;
    const current = () => observed === operation && ticket.current() && selection() === previous;
    polling = true;
    void call(ticket.source, ticket.owner, { kind: "status", token: previous.token })
      .then((raw) => {
        if (current()) {
          const next = dvdSelection(raw);
          setSelection(next);
          if (next?.media.error) setError(nativeMessage(next.media.error));
        }
      })
      .catch((e) => {
        if (current()) setError(message(e));
      })
      .finally(() => {
        polling = false;
      });
  }, 250);
  createEffect(() => {
    options.identity();
    listing++;
    setSources([]);
    setChosen({});
    void untrack(stop).catch((e) => {
      if (!disposed) setError(message(e));
    });
  });
  createEffect(() => {
    if (!options.allowed()) {
      listing++;
      setSources([]);
      setChosen({});
      void untrack(stop).catch((e) => {
        if (!disposed) setError(message(e));
      });
    }
  });
  let updating = 0;
  const configuring = createMemo(() => selection()?.token + ":" + selection()?.media.status);
  createEffect(() => {
    options.revision();
    configuring();
    const current = untrack(selection),
      ticket = held,
      attempt = starts,
      revision = ++updating;
    if (!current || !ticket?.current() || current.media.status !== "playing") return;
    const samePlayback = () =>
      ticket.current() && starts === attempt && selection()?.token === current.token;
    const admitted = () => revision === updating && samePlayback();
    void options
      .profile()
      .then(async (profile) => {
        if (!admitted()) return;
        await call(ticket.source, ticket.owner, {
          kind: "configure",
          token: current.token,
          policy: options.policy(),
          profile,
        });
      })
      .catch(async (e) => {
        if (admitted()) {
          try {
            await control({ kind: "pause" });
          } catch {
            /* The exact native source remains suppressed on failure. */
          }
          if (samePlayback()) setError(message(e));
        }
      });
  });
  onCleanup(() => {
    clearInterval(timer);
    void stop().catch(() => {});
    disposed = true;
  });
  async function volume(value: number) {
    if (!Number.isFinite(value) || value < 0 || value > 1) return;
    wantedVolume = value;
    if (writingVolume) return;
    writingVolume = true;
    let admission: ReturnType<typeof capture> | undefined;
    try {
      while (wantedVolume !== undefined) {
        const value = wantedVolume;
        wantedVolume = undefined;
        const previous = selection(),
          ticket = held;
        admission = ticket;
        if (!previous || !ticket?.current()) continue;
        await call(ticket.source, ticket.owner, { kind: "volume", token: previous.token, value });
        if (ticket.current()) options.rememberVolume(value);
      }
    } catch (e) {
      if (admission?.current()) setError(message(e));
    } finally {
      writingVolume = false;
    }
  }
  return {
    /** Which of the two video views the transport and its choices belong to. */
    mode,
    /** Leave the other view's disc before showing this one. */
    show: async (next: VideoMode) => {
      if (next === mode()) return;
      if (selection()) await stop();
      if (!disposed) setMode(next);
    },
    sources,
    sourceId,
    refreshSources,
    choose,
    playSource,
    closeSource: async () => {
      if (busy()) return;
      if (!selection() && sources().find((row) => row.id === sourceId())?.ready)
        await choose(sourceId());
      if (selection()) await maintain("eject");
    },
    selection,
    opening,
    reading,
    refreshing,
    ejecting: () => busy() && maintenance() === "eject",
    refresh: () => maintain("refresh"),
    cancelRefresh: () => {
      if (!refreshing()) return;
      starts++;
      setMaintenance(undefined);
    },
    eject: () => maintain("eject"),
    busy,
    error,
    open,
    active: () => !!selection() && foreground(),
    playing: () => selection()?.media.status === "playing",
    pauseForHandoff,
    pause,
    resume,
    perform,
    stop: async () => {
      const request = operation + 1;
      setError("");
      try {
        await stop();
      } catch (e) {
        if (!disposed && operation === request) setError(message(e));
      }
    },
    control: (command: DvdCommand) => run(() => control(command)),
    volume,
    mute: async () => {
      const value = await options.volume();
      await volume(value === 0 ? (options.unmutedVolume?.() ?? 0.5) : 0);
    },
  };
}
