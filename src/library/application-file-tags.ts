import { createEffect } from "solid-js";
import { columns, type TagRow } from "../tag-editor/model";
import { qualifyTagReference } from "../tag-editor/read";
import { mbid } from "../tag-editor/identification-model";
import { readTagSelection } from "../tag-editor/selection";
import { tagEditorPlayback } from "../tag-editor/playback-controller";
import { applicationPage } from "./application-controls";
import type { useLibrary } from "./context";

type Library = ReturnType<typeof useLibrary>;

const encodedSize = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

function fieldKeys(row: TagRow) {
  return [
    ...new Set([
      ...columns.map(([key]) => key),
      ...row.snapshot.available,
      ...Object.keys(row.snapshot.fields),
      ...Object.keys(row.draft),
    ]),
  ];
}

function fieldPage(row: TagRow, field: string | null | undefined, offset: number, limit: number) {
  const keys = fieldKeys(row);
  if (!field)
    return applicationPage(
      keys.map((key) => ({
        field: key,
        original_values: row.snapshot.fields[key]?.length ?? 0,
        proposed_values: row.draft[key]?.length ?? 0,
      })),
      offset,
      limit,
    );
  if (!keys.includes(field)) throw Error("Unknown tag field");
  const fragments = (version: "original" | "proposed", values: string[]) =>
    values.flatMap((value, index) => {
      const parts = value.match(/[\s\S]{1,1024}/gu) ?? [""];
      return parts.map((text, part) => ({
        version,
        index,
        part,
        last: part === parts.length - 1,
        text,
      }));
    });
  return applicationPage(
    [
      ...fragments("original", row.snapshot.fields[field] ?? []),
      ...fragments("proposed", row.draft[field] ?? []),
    ],
    offset,
    limit,
  );
}

/** File publication remains owned by the editor's visible review and the engine's approval checks. */
export function installFileTagApplicationControls(library: Library) {
  const controls = library.applicationControls;
  let pictureRequest = 0;
  let pictureTransfer:
    { scope: unknown; reference: string; id: string; role: number; blob: Blob } | undefined;
  createEffect(() => {
    library.session();
    library.source();
    pictureRequest++;
    pictureTransfer = undefined;
  });
  controls.register("file_tags", async (command, admission) => {
    const { owner, source, current } = admission;
    if (
      owner.account.role !== "admin" ||
      library.session() !== owner ||
      library.source() !== source
    )
      throw Error("File tags require the selected administrator");
    const editor = library.tagEditor;
    const status = () => ({
      files: editor.rows().length,
      selected: editor.selected().length,
      include_excluded: editor.includeExcluded(),
      draft_files: editor.pending().length,
      busy: editor.busy(),
      review_open: !!editor.review(),
      requires_primary_password: editor.approval(),
      requires_human_review: true,
      error: editor.error().slice(0, 512),
      notice: (editor.notice() || editor.identification.message()).slice(0, 512),
    });
    const checkCurrent = () => {
      if (!current()) throw Error("Phémios account changed during the operation");
    };
    const reference = (value: string | null | undefined) => {
      if (
        !value ||
        !/^(track|video):\S/.test(value) ||
        value.length > 8192 ||
        /\p{Cc}/u.test(value)
      )
        throw Error("An exact track or album-video reference is required");
      return qualifyTagReference(value, source);
    };
    const row = () => {
      const target = reference(command.reference);
      const result = editor.rows().find((item) => item.reference === target);
      if (!result) throw Error("Add the exact file reference to the editor first");
      return result;
    };
    const existing = () => {
      const selected = (command.references ?? []).map(reference);
      if (selected.some((target) => !editor.rows().some((item) => item.reference === target)))
        throw Error("Add the exact file references to the editor first");
      return selected;
    };
    const offset = command.offset ?? 0,
      limit = command.limit ?? 10;
    const identification = editor.identification;
    const openEditor = () =>
      controls.execute({ type: "navigate", route: "#/tag-editor" }, admission);
    const requireWritable = () => {
      if (!editor.writable())
        throw Error("The file tag editor is busy or awaiting human confirmation");
    };
    const start = (work: () => Promise<unknown>) => {
      requireWritable();
      // The relay acknowledgement is shorter than full-file and provider reads.
      // The editor retains the error and result for Status, including after a timeout.
      void work().catch(() => {});
      return { accepted: true, ...status() };
    };
    const id = () => {
      if (!mbid(command.id)) throw Error("An exact MusicBrainz identifier is required");
      return command.id;
    };
    switch (command.operation) {
      case "status":
        return status();
      case "list":
        return applicationPage(
          editor.rows().map((item) => {
            const selected = editor.selected().includes(item.reference);
            const { acoustic, ...row } = item;
            const result = { ...row, ...(acoustic ? { acousticRevision: acoustic.revision } : {}) };
            return encodedSize(result) <= 8192
              ? { ...result, selected }
              : {
                  reference: item.reference,
                  file_name: item.file_name.slice(0, 512),
                  format: item.snapshot.format,
                  cached: item.snapshot.revision === null,
                  readOnly: item.readOnly?.slice(0, 512),
                  changed: Object.keys(item.draft).some((field) => editor.changed(item, field)),
                  selected,
                  compact: true,
                };
          }),
          offset,
          limit,
        );
      case "fields":
        return fieldPage(row(), command.field, offset, limit);
      case "recordings": {
        const analysis = identification.analysis();
        return {
          reference: analysis?.reference ?? null,
          ...applicationPage(analysis?.matches ?? [], offset, limit),
        };
      }
      case "editions":
        return {
          recording: identification.recording(),
          provider_next_offset: identification.next(),
          ...applicationPage(identification.editions(), offset, limit),
        };
      case "positions":
        return {
          release: identification.release(),
          position: identification.position(),
          ...applicationPage(
            identification
              .positions()
              .map(({ disc, track }) => ({ disc, track, position: `${disc}:${track}` })),
            offset,
            limit,
          ),
        };
      case "pictures": {
        const targets = command.references ? existing() : [row().reference],
          pictures = editor.pictures;
        if (!pictures || !targets.length || targets.some((target) => !target.startsWith("track:")))
          throw Error("Embedded artwork requires audio tracks and a compatible Aède");
        const inventory = await pictures.inventory([...new Set(targets)], current);
        checkCurrent();
        if (!inventory) throw Error("No embedded picture inventory was returned");
        return { ...applicationPage(inventory.items, offset, limit), partial: inventory.partial };
      }
      case "picture": {
        const target = row().reference,
          pictures = editor.pictures;
        const { id, role } = command,
          scope = editor.identity();
        if (!pictures || !target.startsWith("track:") || !id || role == null)
          throw Error("An audio track, picture identity and role are required");
        let transfer = pictureTransfer;
        if (!offset) {
          const ticket = ++pictureRequest;
          pictureTransfer = undefined;
          const inventory = await pictures.inventory([target], current);
          checkCurrent();
          const file = inventory?.items.find((item) => item.id === id && item.role === role);
          if (!file) throw Error("This embedded image is no longer available");
          const result = await pictures.preview(file, current);
          checkCurrent();
          if (!result) throw Error("This embedded image is no longer available");
          if (ticket !== pictureRequest)
            throw Error("Another picture transfer replaced this request");
          transfer = { scope, reference: target, id, role, blob: result.blob };
          pictureTransfer = transfer;
        }
        if (
          !transfer ||
          transfer.scope !== scope ||
          transfer.reference !== target ||
          transfer.id !== id ||
          transfer.role !== role
        )
          throw Error("Start this picture transfer at offset 0");
        const { blob } = transfer;
        if (!Number.isSafeInteger(offset) || offset < 0 || offset >= blob.size)
          throw Error("Picture offset is out of range");
        const end = Math.min(blob.size, offset + 4096);
        const bytes = new Uint8Array(await blob.slice(offset, end).arrayBuffer());
        checkCurrent();
        return {
          id,
          role,
          mime: blob.type,
          bytes: blob.size,
          offset,
          encoded: Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(""),
          next_offset: end < blob.size ? end : null,
        };
      }
      case "review":
        if (editor.review()) {
          await openEditor();
          return status();
        }
        if (!editor.pending().length) throw Error("There are no file tag drafts to review");
        requireWritable();
        await openEditor();
        checkCurrent();
        return start(() => editor.beginReview());
      case "cancel_review":
        if (editor.busy()) throw Error("Wait for the current editor operation");
        editor.cancelReview();
        return status();
      case "add": {
        requireWritable();
        const added = await editor.add((command.references ?? []).map(reference));
        return { added, ...status() };
      }
      case "import": {
        requireWritable();
        const raw = command.reference;
        if (!raw || !/^(release|artist|label):\S/.test(raw))
          throw Error("An exact album, artist or label reference is required");
        const reference = qualifyTagReference(raw, source);
        const selection = await readTagSelection(
          { key: reference, title: "", detail: "", reference, source },
          owner,
          library.albums(),
          library.artists(),
          library.trackSources().find((entry) => entry.source === source)?.scannedAt,
          current,
          editor.includeExcluded(),
        );
        checkCurrent();
        if (!selection?.length) throw Error("This selection has no available files");
        const added = await editor.add(selection.map((item) => item.reference));
        return { added, ...status() };
      }
      case "play": {
        const target = row();
        const result = await tagEditorPlayback(library).play(target, current);
        if (result === false || library.player.error())
          throw Error(library.player.error() || "This file is unavailable for playback");
        return { reference: target.reference };
      }
      case "verify":
        if (!editor.selected().length) throw Error("Select the files to verify first");
        return start(() => editor.verify());
      case "musicbrainz":
        if (!editor.selected().length) throw Error("Select the files to identify first");
        return start(() => editor.musicbrainz(id()));
      case "analyze": {
        const target = row();
        if (target.readOnly) throw Error("This file is read-only");
        return start(() => identification.analyze(target.reference));
      }
      case "choose_recording": {
        const recording = id();
        if (!identification.analysis()?.matches.some((item) => item.id === recording))
          throw Error("Choose a recording returned by analysis");
        return start(() => identification.chooseRecording(recording));
      }
      case "more_editions":
        if (identification.next() === null) throw Error("There are no more editions");
        return start(async () => identification.moreEditions());
      case "choose_edition": {
        const edition = id();
        if (!identification.editions().some((item) => item.id === edition))
          throw Error("Choose an edition returned by the editor");
        return start(() => identification.chooseEdition(edition));
      }
      default:
        requireWritable();
        switch (command.operation) {
          case "select":
            editor.selectRows(existing());
            break;
          case "remove":
            editor.removeSelected(existing());
            break;
          case "reorder": {
            const order = existing();
            if (order.length !== editor.rows().length || new Set(order).size !== order.length)
              throw Error("Provide each editor file exactly once");
            editor.reorder(order);
            break;
          }
          case "number":
            if (!editor.selected().length) throw Error("Select the files to number first");
            editor.number(command.first ?? 1);
            break;
          case "stage":
            editor.stage(
              (command.edits ?? []).map((edit) => ({
                ...edit,
                reference: reference(edit.reference),
              })),
            );
            break;
          case "discard":
            editor.discard(existing());
            break;
          case "restore": {
            const target = row(),
              field = command.field;
            if (target.readOnly || !field || !fieldKeys(target).includes(field))
              throw Error("Unknown or read-only tag field");
            editor.restore(target.reference, field);
            break;
          }
          case "choose_position": {
            const position = command.position;
            if (
              !position ||
              !identification.positions().some((row) => `${row.disc}:${row.track}` === position)
            )
              throw Error("Choose a disc and track position returned by the editor");
            identification.choosePosition(position);
            break;
          }
          case "propose":
            if (!identification.position())
              throw Error("Choose an edition and track position first");
            identification.propose();
            break;
          case "include_excluded":
            if (typeof command.enabled !== "boolean") throw Error("An enabled value is required");
            editor.includeExclusions(command.enabled);
            break;
        }
        return status();
    }
  });
}
