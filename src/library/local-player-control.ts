import type { ApplicationCommand } from "./application-command";
import { applicationCollectionSelection } from "./application-collection";
import { createEffect, createMemo, onCleanup } from "solid-js";
import { isNative, listenForLocalPlayer, requestAede } from "../platform/desktop";
import { controlAudioShortcut, toggleAudioShortcut } from "../navigation/audio-shortcut";
import { searchEngines } from "./global-search";
import { engineReference, referenceSource } from "./sources";
import type { useLibrary } from "./context";
type Library = ReturnType<typeof useLibrary>;
import type { AccountSession } from "./server";

/** Wire requests carry exact local identities, never a path to open or a separate audio renderer. */
export type LocalPlayerRequest = {
  action: "status" | "play" | "pause" | "resume" | "next" | "previous" | "stop" | "application";
  command?: ApplicationCommand | null;
  reference?: string | null;
  query?: string | null;
};
/** Use the same account, handoff and transport as the visible player. */
export async function localPlayerCommand(
  library: Library,
  owner: AccountSession,
  current: () => boolean,
  request: LocalPlayerRequest,
) {
  const source = library.source();
  const inspection =
    request.action === "status" ||
    (request.action === "application" && request.command?.type === "capabilities");
  const changing = () => library.accountChanging();
  const ownerAdmitted = () =>
    current() &&
    library.session() === owner &&
    library.source() === source &&
    library.parental.available(source) &&
    ["user", "admin"].includes(owner.account.role);
  const admitted = () => ownerAdmitted() && (inspection || !changing());
  if (!ownerAdmitted()) throw Error("Phémios local account changed or is unavailable");
  if (!inspection && changing())
    throw Error("Phémios account transition is in progress; inspect status before retrying");
  if (request.action === "application") {
    if (!request.command) throw Error("Missing Phémios application command");
    if (!inspection) library.idleSession.activity();
    return library.applicationControls.execute(request.command, {
      source,
      owner,
      current: admitted,
    });
  }
  const player = library.player;
  const snapshot = () => {
    const state = player.state(),
      row = player.current();
    return {
      player: "phemios",
      account: owner.account.id,
      account_changing: changing(),
      source,
      status: state.status,
      reference: state.reference
        ? engineReference(state.reference, referenceSource(state.reference))
        : null,
      title: row?.title?.slice(0, 1024) ?? null,
      position_ms: state.position_ms,
      duration_ms: state.duration_ms,
      index: state.index,
      total: state.total,
      volume: state.volume,
      history_confirmed: state.history_confirmed,
      busy: player.busy(),
      error: (player.error() || state.error).slice(0, 512),
    };
  };
  const external = () =>
    library.albumVideo.current()
      ? { kind: "video", actor: library.albumVideo, title: library.albumVideo.title() }
      : library.podcast.episode()
        ? { kind: "podcast", actor: library.podcast, title: library.podcast.episode()?.title }
        : library.radio.station()
          ? { kind: "radio", actor: library.radio, title: library.radio.station()?.name }
          : undefined;
  const snapshotWithMedia = () => {
    const media = external();
    if (media) {
      const actor = media.actor;
      return {
        ...snapshot(),
        kind: media.kind,
        status: actor.status(),
        title: media.title?.slice(0, 1024),
        position_ms: "position" in actor ? Math.round(actor.position() * 1000) : actor.playedMs(),
        duration_ms:
          "duration" in actor && actor.duration() > 0 ? Math.round(actor.duration() * 1000) : null,
        index: 0,
        total: 1,
        volume: actor.volume(),
        error: actor.error().slice(0, 512),
        busy: false,
        reference: null,
        history_confirmed: false,
      };
    }
    if (library.mtv?.active() && !library.mtv.paused())
      return {
        ...snapshot(),
        kind: "mtv",
        status: "playing",
        title: "MTV",
        reference: null,
        position_ms: null,
        duration_ms: null,
        index: 0,
        total: 1,
        volume: library.mtv.media()?.volume ?? null,
        error: "",
        busy: false,
        history_confirmed: false,
      };
    return snapshot();
  };
  if (request.action === "status") return snapshotWithMedia();
  if (request.action !== "play" && !external() && library.mtv?.active() && !library.mtv.paused())
    throw Error("MTV owns playback; use the dedicated phemios_application MTV commands");
  library.idleSession?.activity();
  const controlled = request.action === "play" ? undefined : external();
  if (!controlled && player.busy())
    throw Error("Phémios player is busy; inspect status before retrying");
  if (request.action === "play") {
    let reference = request.reference;
    if (request.query != null) {
      if (
        reference != null ||
        !request.query.trim() ||
        request.query.length > 512 ||
        /\p{Cc}/u.test(request.query)
      )
        throw Error("Invalid album query");
      const revision = player.transportRevision();
      const reply = await searchEngines(
        {
          query: request.query,
          kind: "albums",
          offset: 0,
          limit: 2,
          owners: [{ source, session: owner }],
        },
        (path, query, source, session) => requestAede(path, query, "GET", null, source, session),
        admitted,
      );
      if (!admitted()) throw Error("Phémios account changed during album lookup");
      if (player.busy() || player.transportRevision() !== revision)
        throw Error("Phémios playback changed during album lookup");
      if (reply.errors.length) throw Error(reply.errors.join("; "));
      const page = reply.sources[0]?.groups.albums;
      if (page?.total !== 1 || !page.items[0]?.reference)
        throw Error(`Album lookup needs exactly one match; found ${page?.total ?? 0}`);
      reference = engineReference(page.items[0].reference, source);
    }
    if (
      !reference ||
      reference.length > 8192 ||
      /\p{Cc}/u.test(reference) ||
      !/^(release|artist|track|collection):[^\s]/.test(reference) ||
      reference.includes(":@phemios/")
    )
      throw Error("Provide an exact unqualified album, artist, track or collection reference");
    if (reference.startsWith("collection:")) {
      if (!player.canStart(`track:@phemios/${source}/queue`))
        throw Error("Phémios refused this collection");
      await player.readSelection(
        applicationCollectionSelection(library, reference, { source, owner, current: admitted }),
        source,
      );
    } else {
      const colon = reference.indexOf(":"),
        qualified = `${reference.slice(0, colon + 1)}@phemios/${source}/${reference.slice(colon + 1)}`;
      if (!player.canStart(qualified)) throw Error("Phémios refused this playback selection");
      await player.startReference(qualified);
    }
  } else {
    if (request.reference != null || request.query != null)
      throw Error("This transport command does not accept a reference");
    if (
      !player.queue().length &&
      !library.radio.station() &&
      !library.podcast.episode() &&
      !library.albumVideo.current()
    )
      throw Error("Phémios has no active playback or prepared queue");
    if (request.action === "next" || request.action === "previous") {
      const video = library.albumVideo.current();
      if (video && !video.queued) {
        if (!library.albumVideo.canStep(request.action === "next" ? 1 : -1))
          throw Error("Video navigation is unavailable at this position");
      } else {
        if (
          !video &&
          (library.podcast.episode() || (library.radio.station() && !player.radioQueueActive()))
        )
          throw Error(
            "Next/previous is unavailable for this media; choose an exact episode or station",
          );
        if (player.busy()) throw Error("Phémios player is busy; inspect status before retrying");
      }
    }
    if (request.action === "pause" || request.action === "resume")
      await toggleAudioShortcut(library, "", {
        intent: request.action === "resume" ? "play" : "pause",
      });
    else if (
      request.action === "next" ||
      request.action === "previous" ||
      request.action === "stop"
    ) {
      if ((await controlAudioShortcut(request.action, library)) === false)
        throw Error("Queue navigation is unavailable at this position");
    } else throw Error("Unknown Phémios player command");
  }
  if (!admitted()) throw Error("Phémios local account changed during playback admission");
  const error = controlled ? controlled.actor.error() : player.error();
  if (error) throw Error(error);
  return snapshotWithMedia();
}
/** Retire the native registration on account/policy replacement and acknowledge only its requests. */
export function createLocalPlayerControl(library: Library, failure: (error: unknown) => void) {
  const scope = createMemo(() => {
    const owner = library.session(),
      source = library.source();
    return owner?.nativeSession &&
      library.parental.available(source) &&
      ["user", "admin"].includes(owner.account.role)
      ? { owner, source, policy: library.parental.viewScope() }
      : undefined;
  });
  createEffect(() => {
    const held = scope();
    if (!held || !isNative()) return;
    let active = true,
      pending = false,
      unlisten: (() => Promise<void>) | undefined;
    const current = () => active && scope() === held;
    void listenForLocalPlayer(
      held.owner.nativeSession!,
      async (request) => {
        if (!current() || pending) throw Error("Phémios player registration expired or is busy");
        pending = true;
        try {
          return await localPlayerCommand(library, held.owner, current, request);
        } finally {
          pending = false;
        }
      },
      held.source,
    )
      .then(async (cleanup) => {
        if (!active) await cleanup?.();
        else unlisten = cleanup;
      })
      .catch((error) => {
        if (active) failure(error);
      });
    onCleanup(() => {
      active = false;
      void unlisten?.().catch(failure);
    });
  });
}
