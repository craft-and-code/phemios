import { globalKinds, searchEngines } from "./global-search";
import { readPreferences } from "./preferences";
import { readMenuPreferences } from "../navigation/menu-preferences";
import { parseHomeSettings, defaultHomeSettings } from "../home/settings";
import { parseAudioPreferences } from "./audio-preferences";
import { parseShortcuts } from "../navigation/shortcuts-policy";
import { requestAede } from "../platform/desktop";
import { engineReference, type SourceId } from "./sources";
import type { useLibrary } from "./context";
import { applicationPage } from "./application-controls";
import { annotationWriter, type AnnotationPatch } from "./annotation-writes";
import { interfacePreferences } from "./account-preferences";
import { announceSetting, parseAccountSettings } from "./saved-settings";
type Library = ReturnType<typeof useLibrary>;
/** Only exact identities owned by the admitted source may enter an existing catalogue operation. */
export function applicationReference(reference: string, source: SourceId) {
  if (
    !/^(release|artist|track|video|collection|label|recording|work|release_group|genre):[^\s]/.test(
      reference,
    ) ||
    reference.length > 8192 ||
    /\p{Cc}/u.test(reference)
  )
    throw Error("Invalid catalogue reference");
  const raw = engineReference(reference, source),
    colon = raw.indexOf(":");
  return `${raw.slice(0, colon + 1)}@phemios/${source}/${raw.slice(colon + 1)}`;
}
/** Reuse the queue actor, current media and account writer rather than editing their state. */
export function installLibraryApplicationControls(library: Library) {
  const controls = library.applicationControls,
    player = library.player;
  controls.register("file_tags", async (command, admission) => {
    if (
      admission.owner.account.role !== "admin" ||
      library.session() !== admission.owner ||
      library.source() !== admission.source
    )
      throw Error("Only the selected administrator can prepare file tags");
    const editor = library.tagEditor;
    if (command.operation === "list")
      return applicationPage(editor.rows(), command.offset ?? 0, command.limit ?? 10);
    const reference = (value: string) => applicationReference(value, admission.source);
    if (command.operation === "add")
      return { added: await editor.add((command.references ?? []).map(reference)) };
    if (command.operation === "discard") editor.discard((command.references ?? []).map(reference));
    if (command.operation === "stage")
      editor.stage(
        (command.edits ?? []).map((edit) => ({ ...edit, reference: reference(edit.reference) })),
      );
    return { draft_files: editor.pending().length, requires_human_review: true };
  });
  controls.register("search", async (command, admission) => {
    const offset = command.offset ?? 0,
      limit = command.limit ?? 20;
    if (
      !command.query.trim() ||
      command.query.length > 512 ||
      /\p{Cc}/u.test(command.query) ||
      !globalKinds.includes(command.kind) ||
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 50
    )
      throw Error("Invalid catalogue search");
    const reply = await searchEngines(
      {
        query: command.query,
        kind: command.kind,
        offset,
        limit,
        owners: [{ source: admission.source, session: admission.owner }],
      },
      (path, query, source, owner) => requestAede(path, query, "GET", null, source, owner),
      admission.current,
    );
    if (!admission.current()) throw Error("Phémios account changed during search");
    if (reply.errors.length) throw Error(reply.errors.join("; "));
    const page = reply.sources[0]?.groups[command.kind];
    if (!page) throw Error("No catalogue search page returned");
    const bounded = applicationPage(
      page.items.map((item) => ({
        ...item,
        ...(item.reference ? { reference: engineReference(item.reference, admission.source) } : {}),
        ...(item.release ? { release: engineReference(item.release, admission.source) } : {}),
      })),
      0,
      limit,
    );
    const next = offset + bounded.items.length;
    return {
      ...bounded,
      source: admission.source,
      account: admission.owner.account.id,
      offset,
      total: page.total,
      next_offset: next < page.total ? next : null,
    };
  });
  controls.register("queue", async (command, admission) => {
    const rows = player.queue();
    if (command.operation === "list")
      return applicationPage(
        rows.map((row) => ({
          occurrence: row.index,
          reference: row.reference,
          title: row.title,
          artist: row.artist,
        })),
        command.offset ?? 0,
        command.limit ?? 20,
      );
    if (player.busy()) throw Error("Phémios player is busy");
    if (command.operation === "append") {
      if (!command.reference) throw Error("Append requires a catalogue reference");
      const reference = applicationReference(command.reference, admission.source);
      if (!player.canStart(reference)) throw Error("Selection refused by Phémios");
      const count = await player.appendReference(reference);
      if (!count) throw Error(player.error() || "No queue entry was appended");
      return { appended: count, total: player.queue().length };
    }
    let confirmed: boolean | void;
    if (command.operation === "clear") confirmed = await player.clearQueue();
    else {
      const id = command.occurrence;
      if (id == null || !rows.some((row) => row.index === id))
        throw Error("Unknown queue occurrence; list the queue first");
      if (command.operation === "remove") confirmed = await player.removeOccurrence(id);
      else confirmed = await player.playQueueOccurrence(id);
    }
    if (confirmed === false || player.error())
      throw Error(player.error() || "Phémios refused this queue operation");
    return { total: player.queue().length };
  });
  controls.register("volume", async ({ value }) => {
    if (!Number.isFinite(value) || value < 0 || value > 1)
      throw Error("Volume must be between 0 and 1");
    if (library.mtv.active() && !library.mtv.paused()) library.mtv.setVolume(value);
    else if (library.albumVideo.current()) library.albumVideo.changeVolume(value);
    else if (library.podcast.episode()) library.podcast.changeVolume(value);
    else if (library.radio.station()) library.radio.changeVolume(value);
    else {
      await player.volume(value);
      if (player.error()) throw Error(player.error());
    }
    return { volume: value };
  });
  controls.register("seek", async ({ position_ms }) => {
    if (!Number.isSafeInteger(position_ms) || position_ms < 0) throw Error("Invalid seek position");
    if (library.mtv.active() && !library.mtv.paused()) {
      library.mtv.seek(position_ms);
      return { position_ms };
    }
    if (library.radio.station()) throw Error("A live radio cannot seek");
    const media = library.albumVideo.current()
      ? library.albumVideo
      : library.podcast.episode()
        ? library.podcast
        : undefined;
    if (media) {
      const duration = media.duration();
      if (
        !Number.isFinite(duration) ||
        duration <= 0 ||
        !["playing", "paused", "ended"].includes(media.status())
      )
        throw Error("Media is not ready for seeking");
      if (position_ms > duration * 1000) throw Error("Position exceeds media duration");
      media.seek(position_ms / 1000);
    } else {
      if (!player.state().reference) throw Error("No catalogue track is selected");
      const duration = player.state().duration_ms;
      if (duration != null && position_ms > duration)
        throw Error("Position exceeds track duration");
      await player.seek(position_ms);
      if (player.error()) throw Error(player.error());
    }
    return { position_ms };
  });
  controls.register("annotation", async (command, admission) => {
    const reference = applicationReference(command.reference, admission.source);
    const patch: AnnotationPatch = {};
    if (command.loved != null) patch.loved = command.loved;
    if (command.rating != null) patch.rating = command.rating;
    if (command.clear_rating) patch.rating = null;
    if (command.note != null) patch.note = command.note;
    if (command.clear_note) patch.note = null;
    if (command.tags != null) patch.tags = command.tags;
    if (!Object.keys(patch).length) throw Error("No annotation change was supplied");
    const writer = annotationWriter({
      reference,
      active: admission.current,
      request: (body) =>
        requestAede(
          "/api/me/v1/annotation",
          { ref: reference },
          "PUT",
          body,
          admission.source,
          admission.owner,
        ),
      publish: (saved) => library.updateAnnotation(reference, saved),
      pending: () => {},
    });
    const saved = await writer.write(patch);
    return {
      reference,
      loved: saved?.loved ?? false,
      rating: saved?.rating ?? null,
      note_saved: patch.note !== undefined,
      tags_saved: patch.tags !== undefined,
    };
  });
  controls.register("preference", async ({ key, value }) => {
    if (key === "session_idle_minutes") {
      if (value == null) return { key, value: library.idleSession.minutes() };
      if (typeof value !== "number") throw Error("Invalid inactivity preference");
      library.idleSession.setMinutes(value);
      if (library.idleSession.error()) throw Error(library.idleSession.error());
      return { key, value: library.idleSession.minutes() };
    }
    const keys = {
      appearance: "phemios.appearance",
      navigation: "phemios.navigation.v1",
      home: "phemios.home.v1",
      shortcuts: "phemios.shortcuts.v1",
      audio: "phemios.audio.v1",
      duration: "phemios.duration",
      keep_awake: "phemios.keep-awake",
      spectrum: "phemios.spectrum",
      spectrum_style: "phemios.spectrum-style",
      visualizer: "phemios.visualizer",
    } as const;
    if (!library.savedSettings.ready()) throw Error("Account preferences are still loading");
    const name = keys[key];
    if (value == null) {
      const raw = interfacePreferences.getItem(name);
      const current =
        key === "appearance"
          ? readPreferences(interfacePreferences)
          : key === "navigation"
            ? readMenuPreferences(interfacePreferences)
            : key === "home"
              ? parseHomeSettings(raw ? JSON.parse(raw) : defaultHomeSettings())
              : key === "audio"
                ? parseAudioPreferences(raw)
                : key === "shortcuts"
                  ? parseShortcuts(raw)
                  : raw
                    ? (JSON.parse(raw) as unknown)
                    : null;
      return { key, value: current };
    }
    parseAccountSettings({ values: { [name]: value } });
    interfacePreferences.setItem(name, JSON.stringify(value));
    announceSetting(name, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent("phemios-settings-loaded"));
    await library.savedSettings.flush();
    if (library.savedSettings.error()) throw Error(library.savedSettings.error());
    return { key, value };
  });
}
