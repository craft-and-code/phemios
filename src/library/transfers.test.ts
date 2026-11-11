import { exportReferenceBatches } from "./transfers";
import { selectedExportReferences } from "./transfers";
import { expect, it } from "vitest";
import { addTransferSelection, transferProgress, transferError } from "./transfers";
import type { PlayableSelection } from "./playback-selection";
const track = (reference: string): PlayableSelection => ({
  reference,
  title: reference,
  album: null,
  artist: "Example",
  number: 1,
  albumTotal: 1,
});
it("deduplicates source files while preserving selection order and distinct library origins", () => {
  const a = track("track:@phemios/local/a"),
    b = track("track:@phemios/server/a");
  expect(addTransferSelection([a], [b, a]).map((r) => r.reference)).toEqual([
    a.reference,
    b.reference,
  ]);
  expect(() =>
    addTransferSelection(
      [],
      Array.from({ length: 4097 }, (_, i) => track(`track:${i}`)),
    ),
  ).toThrow();
});
it("does not mistake a downloaded original for a completed destination transfer", () => {
  expect(
    transferProgress({
      phase: "downloading",
      running: true,
      done: 1,
      total: 4,
      file_bytes: 100,
      file_total: 100,
    }),
  ).toBe(0.25);
  expect(transferProgress({ phase: "complete", running: false, done: 4, total: 4 })).toBe(1);
});

it("explains protected-publication failures without enabling replacement or losing the native diagnostic", () => {
  const original =
    "/Volumes/Example: cannot safely publish a new output (filesystem hard links required; --replace explicitly allows rename publication): Operation not supported (os error 45)";
  const message = transferError(original);
  expect(message).toContain("Autoriser le remplacement des fichiers existants");
  expect(message).toContain("peut écraser");
  expect(message).toContain(original);
});
it("preserves unknown transfer failures verbatim", () => {
  expect(transferError("Example: permission denied")).toBe("Example: permission denied");
});

it("admits only complete export partitions, including explicit excluded-track overrides", () => {
  const refs = ["track:a", "track:b"];
  expect(
    selectedExportReferences(
      { items: [{ reference: "track:b" }], omitted_references: ["track:a"] },
      refs,
    ),
  ).toEqual(["track:b"]);
  expect(
    selectedExportReferences({ items: refs.map((reference) => ({ reference })) }, refs, true),
  ).toEqual(refs);
  expect(() =>
    selectedExportReferences(
      { items: [{ reference: "track:b" }], omitted_references: ["track:a"] },
      refs,
      true,
    ),
  ).toThrow();
  expect(() => selectedExportReferences({ items: [] }, refs)).toThrow();
});

it("keeps long Unicode original paths within the server body and row limits", () => {
  const refs = Array.from({ length: 230 }, (_, i) => `track:/music/${"é🎧".repeat(200)}/${i}.flac`);
  const batches = exportReferenceBatches(refs);
  expect(batches.flat()).toEqual(refs);
  for (const batch of batches) {
    expect(batch.length).toBeLessThanOrEqual(200);
    expect(
      new TextEncoder().encode(JSON.stringify({ references: batch, omit_hidden: true })).byteLength,
    ).toBeLessThan(14 * 1024);
  }
  expect(() => exportReferenceBatches(["track:" + "x".repeat(16000)])).toThrow();
});
