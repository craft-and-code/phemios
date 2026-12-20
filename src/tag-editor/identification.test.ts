import { afterEach, expect, it } from "vitest";
import { fixture, original, owner, reference } from "./test-fixtures";
const recording = "00000000-0000-4000-8000-000000000001";
const edition = "00000000-0000-4000-8000-000000000002";
const trackId = "00000000-0000-4000-8000-000000000003";
const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((end) => end()));
const untagged = {
  ...original,
  fields: {},
  available: [
    "extra:MUSICBRAINZ_TRACKID",
    "extra:MUSICBRAINZ_ALBUMID",
    "extra:MUSICBRAINZ_RELEASETRACKID",
  ],
};
const analysis = () => ({
  items: [{ reference: "track:one", file_name: "one.flac", snapshot: untagged }],
  errors: [],
  requires_approval: false,
  identification: {
    reference: "track:one",
    revision: original.revision,
    matches: [
      {
        id: recording,
        score: 0.98,
        title: "Heard song",
        artist: "Heard artist",
        album: "Possible album",
      },
    ],
  },
});
async function setup() {
  const f = fixture();
  cleanups.push(f.dispose);
  await f.editor.add([reference]);
  f.request.mockImplementation(async (path, raw) => {
    const body = raw as { operation?: string; references?: string[] };
    if (body.operation === "analyze") return analysis();
    if (body.operation === "editions")
      return {
        recording_id: recording,
        items: [
          {
            id: edition,
            title: "Selected edition",
            artist: "Heard artist",
            date: "2001",
            country: "FR",
            format: "CD",
            description: "Deluxe",
            barcode: "",
          },
        ],
        offset: 0,
        total: 1,
        next_offset: null,
      };
    if (path.endsWith("musicbrainz"))
      return {
        source: `https://musicbrainz.org/release/${edition}`,
        items: [
          {
            track: 3,
            disc: 1,
            recording_id: recording,
            release_track_id: trackId,
            fields: {
              title: ["Chosen title"],
              album: ["Selected edition"],
              artist: ["Heard artist"],
              track: ["3/12"],
              disc: ["1/1"],
            },
          },
          {
            track: 12,
            disc: 1,
            recording_id: recording,
            fields: { title: ["Bonus alternative"], track: ["12/12"] },
          },
        ],
      };
    return {
      items: [{ reference: "track:one", file_name: "one.flac", snapshot: untagged }],
      errors: [],
      requires_approval: false,
    };
  });
  return f;
}
async function choose(f: Awaited<ReturnType<typeof setup>>) {
  const id = f.editor.identification;
  await id.analyze(reference);
  await id.chooseRecording(recording);
  await id.chooseEdition(edition);
  return id;
}
it("requires explicit performance, edition and ambiguous-position choices and only stages proposed tags", async () => {
  const f = await setup(),
    id = await choose(f);
  expect(id.recording()).toBe(recording);
  expect(id.positions()).toHaveLength(2);
  expect(id.position()).toBe("");
  id.propose();
  expect(f.editor.pending()).toEqual([]);
  id.choosePosition("1:3");
  id.propose();
  expect(f.editor.pending()[0]?.fields).toMatchObject({
    title: ["Chosen title"],
    album: ["Selected edition"],
    track: ["3/12"],
    "extra:MUSICBRAINZ_TRACKID": [recording],
    "extra:MUSICBRAINZ_ALBUMID": [edition],
    "extra:MUSICBRAINZ_RELEASETRACKID": [trackId],
  });
  await f.editor.beginReview();
  expect(f.editor.review()?.[0]?.revision).toBe(original.revision);
  expect(f.request.mock.calls.every(([path]) => !path.endsWith("/write"))).toBe(true);
});
it("refuses an acoustic proposal after the original file has changed and retains its draft", async () => {
  const f = await setup(),
    id = await choose(f);
  id.choosePosition("1:3");
  id.propose();
  f.request.mockResolvedValueOnce({
    items: [
      {
        reference: "track:one",
        file_name: "one.flac",
        snapshot: { ...untagged, revision: "b".repeat(64) },
      },
    ],
    errors: [],
    requires_approval: false,
  });
  await expect(f.editor.beginReview()).rejects.toThrow(/identification sonore/);
  expect(f.editor.review()).toBeUndefined();
  expect(id.analysis()).toBeUndefined();
  expect(f.editor.pending()[0]?.fields.title).toEqual(["Chosen title"]);
  f.editor.discard();
  expect(f.editor.rows()[0]?.acoustic).toBeUndefined();
});

it.each([false, true])(
  "replaces only the prior acoustic proposal (changed file: %s)",
  async (changed) => {
    const f = await setup(),
      id = await choose(f);
    id.choosePosition("1:3");
    id.propose();
    f.editor.change(reference, "artist", ["Manual artist"]);
    f.editor.change(reference, "comment", ["Manual comment"]);

    if (changed) {
      const raw = analysis();
      const revision = "b".repeat(64);
      raw.items[0]!.snapshot = { ...untagged, revision, fields: { genre: ["Updated genre"] } };
      raw.identification.revision = revision;
      f.request.mockResolvedValueOnce(raw);
    }
    await choose(f);
    id.choosePosition("1:12");
    id.propose();

    expect(f.editor.pending()[0]?.fields).toEqual({
      artist: ["Manual artist"],
      comment: ["Manual comment"],
      title: ["Bonus alternative"],
      track: ["12/12"],
      "extra:MUSICBRAINZ_TRACKID": [recording],
      "extra:MUSICBRAINZ_ALBUMID": [edition],
    });
    const row = f.editor.rows()[0];
    expect(row?.draft.genre).toEqual(changed ? ["Updated genre"] : undefined);
    expect(row?.acoustic?.revision).toBe(changed ? "b".repeat(64) : original.revision);
  },
);

it("retires stale candidates before a click can request another edition", async () => {
  const f = await setup(),
    id = await choose(f);
  const refreshed = analysis();
  refreshed.items[0]!.snapshot = { ...untagged, revision: "b".repeat(64) };
  f.request.mockResolvedValueOnce(refreshed);
  await f.editor.verify();

  expect(id.analysis()).toBeUndefined();
  expect(id.editions()).toEqual([]);
  expect(id.positions()).toEqual([]);
  expect(id.resultReference()).toBe(reference);
  expect(id.message()).toMatch(/Relancez l’identification sonore/);
  f.request.mockClear();
  await expect(id.chooseRecording(recording)).rejects.toThrow(/changé/);
  expect(f.editor.error()).toMatch(/Relancez l’identification sonore/);
  expect(f.request).not.toHaveBeenCalled();
});
it("does not choose a match automatically and retires late analysis after account replacement", async () => {
  const f = await setup();
  await f.editor.identification.analyze(reference);
  expect(f.editor.identification.recording()).toBe("");
  expect(f.editor.pending()).toEqual([]);
  let finish!: (value: unknown) => void;
  f.request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const waiting = f.editor.identification.analyze(reference);
  f.setAccount({ ...owner, nativeSession: "replacement" });
  finish(analysis());
  await waiting;
  expect(f.editor.identification.analysis()).toBeUndefined();
  expect(f.editor.rows()).toEqual([]);
});
it("keeps unknown audio untouched and refuses proposals for a removed file", async () => {
  const f = await setup();
  const raw = analysis();
  raw.identification.matches = [];
  f.request.mockResolvedValueOnce(raw);
  await f.editor.identification.analyze(reference);
  expect(f.editor.identification.message()).toMatch(/Aucune correspondance/);
  expect(f.editor.pending()).toEqual([]);
  const id = await choose(f);
  id.choosePosition("1:3");
  f.editor.removeSelected();
  expect(() => id.propose()).toThrow(/changé/);
});

it("restoring every acoustic proposal retires its binding before later manual edits", async () => {
  const f = await setup(),
    id = await choose(f);
  id.choosePosition("1:3");
  id.propose();
  for (const field of Object.keys(f.editor.pending()[0]!.fields))
    f.editor.restore(reference, field);
  expect(f.editor.pending()).toEqual([]);
  expect(f.editor.rows()[0]!.acoustic).toBeUndefined();
  f.editor.change(reference, "title", ["Manual title"]);
  f.request.mockResolvedValueOnce({
    items: [
      {
        reference: "track:one",
        file_name: "one.flac",
        snapshot: { ...untagged, revision: "b".repeat(64) },
      },
    ],
    errors: [],
    requires_approval: false,
  });
  await f.editor.beginReview();
  expect(f.editor.review()?.[0]).toMatchObject({
    revision: "b".repeat(64),
    fields: { title: ["Manual title"] },
  });
});
