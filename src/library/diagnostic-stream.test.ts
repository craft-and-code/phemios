import { createRoot } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createDiagnosticStream, parseDiagnosticTail } from "./diagnostic-stream";
const tail = (revision = 1) => ({
  revision,
  entries: [{ at: 0, event: { category: "http", code: "request_limit" } }],
  incomplete: false,
  dropped_events: 0,
  skipped_records: 0,
});
afterEach(() => vi.useRealTimers());
it("keeps the visible entries on unchanged revisions and pauses polling", async () => {
  vi.useFakeTimers();
  const read = vi.fn(async () => tail());
  const [state, dispose] = createRoot(
    (dispose) => [createDiagnosticStream(() => true, read), dispose] as const,
  );
  await state.refresh();
  const entries = state.data()!.entries;
  await state.refresh();
  expect(state.data()!.entries).toBe(entries);
  state.setLive(false);
  const count = read.mock.calls.length;
  await vi.advanceTimersByTimeAsync(3000);
  expect(read).toHaveBeenCalledTimes(count);
  expect(state.text()).toContain("request_limit");
  dispose();
});
it("does not let an old pending read republish a cleared or closed console", async () => {
  let release!: (value: unknown) => void;
  const read = vi.fn(
    () =>
      new Promise<unknown>((resolve) => {
        release = resolve;
      }),
  );
  const [state, dispose] = createRoot(
    (dispose) => [createDiagnosticStream(() => true, read), dispose] as const,
  );
  const pending = state.refresh();
  await Promise.resolve();
  const retired = state.retirePending();
  release(tail());
  await retired;
  await pending;
  expect(state.data()).toBeUndefined();
  const next = state.refresh();
  await Promise.resolve();
  dispose();
  release(tail(2));
  await next;
  expect(state.data()).toBeUndefined();
});
it("refuses oversized or malformed native entries", () => {
  expect(() =>
    parseDiagnosticTail({
      ...tail(),
      entries: Array.from({ length: 201 }, () => tail().entries[0]),
    }),
  ).toThrow();
  expect(() => parseDiagnosticTail({ ...tail(), entries: [{ at: -1, event: {} }] })).toThrow();
  expect(parseDiagnosticTail(tail()).revision).toBe(1);
});

it("can retry after a synchronous reader failure", async () => {
  const read = vi
    .fn<() => Promise<unknown>>()
    .mockImplementationOnce(() => {
      throw Error("fixture failure");
    })
    .mockResolvedValue(tail());
  const [state, dispose] = createRoot(
    (dispose) => [createDiagnosticStream(() => true, read), dispose] as const,
  );
  await state.refresh();
  await state.refresh();
  expect(read).toHaveBeenCalledTimes(2);
  expect(state.data()?.revision).toBe(1);
  dispose();
});
