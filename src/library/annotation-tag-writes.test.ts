import { expect, it, vi } from "vitest";
import { annotationWriter } from "./annotation-writes";
import { createAnnotationTagWriter } from "./annotation-tag-writes";
it("persists validated tags without needing or overwriting a note, including after view navigation", async () => {
  let active = true;
  let stored: string[] = [];
  const writer = annotationWriter({
    reference: "track:/music/a.flac",
    active: () => active,
    request: async (patch) => {
      stored = patch.tags ?? [];
      return {
        reference: "track:/music/a.flac",
        annotation: {
          reference: "track:/music/a.flac",
          tags: stored,
          note: "Retained note",
          loved: false,
          rating: null,
        },
      };
    },
    publish: () => {},
    pending: () => {},
  });
  const saved = vi.fn();
  let mounted = true;
  const save = createAnnotationTagWriter({
    writer: () => writer,
    current: () => mounted,
    saved,
    failed: vi.fn(),
  });
  const pending = save(["Example"]);
  mounted = false;
  await pending;
  expect(stored).toEqual(["Example"]);
  expect(saved).not.toHaveBeenCalled();
  active = false;
  await save(["Foreign"]);
  expect(stored).toEqual(["Example"]);
});
it("keeps a newer tag draft until its own serialized save has completed ", async () => {
  const callbacks: ((value: unknown) => void)[] = [];
  const saved = vi.fn(),
    failed = vi.fn();
  const writer = annotationWriter({
    reference: "track:/music/a.flac",
    active: () => true,
    request: () => new Promise((done) => callbacks.push(done)),
    publish: () => {},
    pending: () => {},
  });
  const save = createAnnotationTagWriter({
    writer: () => writer,
    current: () => true,
    saved,
    failed,
  });
  const first = save(["A"]),
    second = save(["A", "B"]);
  await Promise.resolve();
  await Promise.resolve();
  const row = (tags: string[]) => ({
    reference: "track:/music/a.flac",
    annotation: { reference: "track:/music/a.flac", tags, note: null, loved: false, rating: null },
  });
  callbacks[0]!(row(["A"]));
  await first;
  expect(saved).not.toHaveBeenCalled();
  await Promise.resolve();
  callbacks[1]!(row(["A", "B"]));
  await second;
  expect(saved).toHaveBeenCalledExactlyOnceWith(["A", "B"]);
});

it("keeps the latest failed draft retryable and reports its save error", async () => {
  const failed = vi.fn(),
    saved = vi.fn();
  const writer = annotationWriter({
    reference: "track:/music/a.flac",
    active: () => true,
    request: async () => {
      throw Error("Store unavailable");
    },
    publish: () => {},
    pending: () => {},
  });
  const save = createAnnotationTagWriter({
    writer: () => writer,
    current: () => true,
    saved,
    failed,
  });
  await save(["Retained draft"]);
  expect(failed).toHaveBeenCalledExactlyOnceWith("Store unavailable");
  expect(saved).not.toHaveBeenCalled();
});
