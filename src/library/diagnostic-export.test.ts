import { createRoot } from "solid-js";
import { expect, it, vi } from "vitest";
import { createDiagnosticExport } from "./diagnostic-export";
it("does not report a cancelled export as saved and serializes native dialogs", async () => {
  let finish!: (saved: boolean) => void;
  const actions = {
    export: vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          finish = resolve;
        }),
    ),
    clear: vi.fn(async () => {}),
  };
  const [state, dispose] = createRoot(
    (dispose) => [createDiagnosticExport(actions), dispose] as const,
  );
  const pending = state.export();
  await state.clear();
  expect(actions.clear).not.toHaveBeenCalled();
  finish(false);
  await pending;
  expect(state.result()).toBe("");
  expect(state.busy()).toBe(false);
  await state.clear();
  expect(state.result()).toBe("cleared");
  dispose();
});
it("discards late dialog results after leaving settings", async () => {
  let finish!: (saved: boolean) => void;
  const [state, dispose] = createRoot(
    (dispose) =>
      [
        createDiagnosticExport({
          export: () =>
            new Promise<boolean>((resolve) => {
              finish = resolve;
            }),
          clear: async () => {},
        }),
        dispose,
      ] as const,
  );
  const pending = state.export();
  dispose();
  finish(true);
  await pending;
  expect(state.result()).toBe("");
});

it("confirms copy only after the clipboard resolves and identifies its busy action", async () => {
  let release!: () => void;
  const [state, dispose] = createRoot(
    (dispose) =>
      [
        createDiagnosticExport({
          export: async () => true,
          clear: async () => {},
          copy: () =>
            new Promise<void>((resolve) => {
              release = resolve;
            }),
        }),
        dispose,
      ] as const,
  );
  const pending = state.copy();
  expect(state.busy()).toBe(true);
  expect(state.action()).toBe("copy");
  expect(state.result()).toBe("");
  release();
  await pending;
  expect(state.result()).toBe("copied");
  expect(state.action()).toBe("");
  dispose();
});
