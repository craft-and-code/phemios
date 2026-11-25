import { t } from "../i18n";
import { createEffect, onCleanup, untrack } from "solid-js";
import { accountPreferenceOwner } from "./account-preferences";
import {
  capturePlaybackBookmark,
  playbackBookmarkStore,
  type PlaybackBookmark,
} from "./playback-bookmark";
import type { PlayableSelection } from "./playback-selection";
import type { PlaybackState } from "./playback-state";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";
/** Private resume state never autoplays, fetches a catalogue or activates another account. */
export function createQueueResume(options: {
  namespace?: string;
  session: (source: SourceId) => AccountSession | undefined;
  scope?: ((source: SourceId) => string | undefined) | undefined;
  rows: () => readonly PlayableSelection[];
  order: () => readonly number[];
  state: () => PlaybackState;
  restore: (saved: PlaybackBookmark) => void;
  failure: (error: unknown) => void;
}) {
  type Entry = {
    store: ReturnType<typeof playbackBookmarkStore>;
    saved?: PlaybackBookmark | undefined;
    restored: boolean;
    session: AccountSession;
    rows?: readonly PlayableSelection[];
    order?: readonly number[];
  };
  const entries = new Map<string, Entry>();
  const ownerAt = (source: SourceId, session: AccountSession | undefined) => {
    const scope = options.scope ? options.scope(source) : "";
    const owner = accountPreferenceOwner(session, source);
    return owner && scope !== undefined
      ? JSON.stringify(options.namespace ? [owner, scope, options.namespace] : [owner, scope])
      : undefined;
  };
  let binding:
    { rows: readonly PlayableSelection[]; session: AccountSession; owner: string } | undefined;
  let pending:
    | {
        entry: Entry;
        owner: string;
        rows: readonly PlayableSelection[];
        order: readonly number[];
        state: PlaybackState;
      }
    | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const enabled = () => typeof window !== "undefined" && typeof localStorage !== "undefined";
  function flush() {
    clearTimeout(timer);
    timer = undefined;
    const held = pending;
    pending = undefined;
    if (!held) return;
    try {
      const entry = held.entry;
      if (
        entry.saved &&
        entry.rows === held.rows &&
        entry.order?.length === held.order.length &&
        entry.order.every((id, index) => id === held.order[index]) &&
        entry.saved.shuffled === held.state.shuffled &&
        entry.saved.repeat === held.state.repeat &&
        held.rows[held.state.index]?.reference === held.state.reference &&
        held.order.includes(held.state.index)
      ) {
        const index = [...held.order].sort((a, b) => a - b).indexOf(held.state.index);
        entry.saved = entry.store.writePosition(
          index,
          held.state.status === "ended" ? 0 : held.state.position_ms,
          held.state.duration_ms,
        );
      } else {
        const saved = capturePlaybackBookmark(held.owner, held.rows, held.order, held.state);
        if (saved) {
          entry.saved = entry.store.write(saved);
          entry.rows = held.rows;
          entry.order = held.order;
        }
      }
    } catch (error) {
      const source = referenceSource(held.rows[0]?.reference ?? "");
      if (
        options.session(source) === held.entry.session &&
        ownerAt(source, held.entry.session) === held.owner
      )
        options.failure(error);
    }
  }
  createEffect(() => {
    if (!enabled()) return;
    const sessions = (["local", "server"] as const).map((source) => ({
      source,
      session: options.session(source),
      owner: ownerAt(source, options.session(source)),
    }));
    const occupied = options.rows().length > 0;
    if (!enabled()) return;
    untrack(() => {
      // Disk owns inactive resume intent. Retaining every profile here also retains
      // its full queue and immutable login for the entire application lifetime.
      for (const [owner, entry] of entries) {
        if (
          sessions.some((current) => current.owner === owner && current.session === entry.session)
        )
          continue;
        if (pending?.entry === entry) flush();
        entries.delete(owner);
      }
      for (const { source, session, owner } of sessions) {
        if (!session || !owner || entries.get(owner)?.session === session) continue;
        const entry: Entry = {
          store: playbackBookmarkStore(localStorage, owner),
          restored: false,
          session,
        };
        entries.set(owner, entry);
        try {
          entry.saved = entry.store.read();
          if (entry.saved?.rows.some((row) => referenceSource(row.reference) !== source))
            throw Error(t("Origine de la file enregistrée invalide."));
        } catch (error) {
          entry.store.refuse();
          entry.saved = undefined;
          entry.restored = true;
          options.failure(error);
        }
      }
      if (occupied) return;
      const available = sessions
        .flatMap(({ owner }) => {
          const entry = owner ? entries.get(owner) : undefined;
          return entry?.saved && !entry.restored ? [entry] : [];
        })
        .sort((a, b) => b.saved!.savedAt - a.saved!.savedAt);
      for (const entry of available) entry.restored = true;
      if (available[0]?.saved) options.restore(available[0].saved);
    });
  });
  createEffect(() => {
    if (!enabled()) return;
    const rows = options.rows(),
      state = options.state();
    const first = rows.find((row) => !!row)?.reference;
    const source = referenceSource(first ?? "");
    const session = first ? options.session(source) : undefined;
    const owner = ownerAt(source, session);
    if (!rows.length) binding = undefined;
    if (
      !enabled() ||
      !session ||
      !owner ||
      !rows.length ||
      state.source === "cd" ||
      state.device === "@hqplayer"
    )
      return;
    untrack(() => {
      if (binding?.rows === rows && (binding.session !== session || binding.owner !== owner))
        return;
      binding = { rows, session, owner };
      const entry = entries.get(owner);
      if (!entry) return;
      entry.restored = true;
      pending = {
        entry,
        owner,
        rows,
        state,
        order: state.queue.length ? state.queue : options.order(),
      };
      if (!timer) timer = setTimeout(flush, 500);
    });
  });
  const close = () => flush();
  if (typeof window !== "undefined") window.addEventListener("pagehide", close);
  onCleanup(() => {
    if (typeof window !== "undefined") window.removeEventListener("pagehide", close);
    flush();
  });
  return {
    flush,
    clear() {
      clearTimeout(timer);
      timer = undefined;
      pending = undefined;
      const ref = options.rows().find((row) => !!row)?.reference;
      if (!ref) return;
      const source = referenceSource(ref),
        session = options.session(source);
      const owner = ownerAt(source, session);
      if (owner) entries.get(owner)?.store.clear();
    },
  };
}
