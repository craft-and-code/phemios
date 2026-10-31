import { createRoot } from "solid-js";
import { expect, it } from "vitest";
import { createAutoEqInput } from "../../packages/ui/autoeq-input";
import { inputFile } from "./autoeq-input.test-support";
import { deferred } from "./equalizer-editor.test-support";
for (const bad of [
  inputFile("malformed.txt", [255]),
  inputFile("oversized.txt", "x".repeat(129)),
]) {
  it(`a refused ${bad.name} cannot silently preview the previously loaded file`, async () => {
    await createRoot(async (dispose) => {
      const input = createAutoEqInput(
        () => 128,
        (text) => text,
      );
      await input.file(inputFile("first.txt", "first correction"));
      expect(input.ready()).toBe(true);
      await input.file(bad);
      expect(input.error()).not.toBe("");
      expect(input.text()).toBe("first correction");
      expect(input.ready()).toBe(false);
      input.setText("explicitly edited correction");
      expect(input.error()).toBe("");
      expect(input.ready()).toBe(true);
      dispose();
    });
  });
}
it("automatic file attribution follows the chosen file and preserves a personal name", async () => {
  await createRoot(async (dispose) => {
    const input = createAutoEqInput(
      () => 128,
      (text) => text,
    );
    await input.file(inputFile("first.txt", "first correction"));
    await input.file(inputFile("second.txt", "second correction"));
    expect(input.metadata().name).toBe("second.txt");
    input.setMetadata({ name: "Personal correction", headphone: "Studio example" });
    await input.file(inputFile("third.txt", "third correction"));
    expect(input.metadata()).toEqual({ name: "Personal correction", headphone: "Studio example" });
    dispose();
  });
});
it("an obsolete file read cannot replace a newer selection or publish after disposal", async () => {
  const pending = deferred<ArrayBuffer>();
  let input!: ReturnType<typeof createAutoEqInput>;
  let old!: Promise<void>;
  const dispose = createRoot((dispose) => {
    input = createAutoEqInput(
      () => 128,
      (text) => text,
    );
    old = input.file({ ...inputFile("old.txt", "old"), arrayBuffer: () => pending.promise });
    return dispose;
  });
  await input.file(inputFile("new.txt", "new correction"));
  pending.resolve(new TextEncoder().encode("old correction").buffer);
  await old;
  expect(input.text()).toBe("new correction");
  expect(input.metadata().name).toBe("new.txt");
  const late = deferred<ArrayBuffer>();
  const loading = input.file({ ...inputFile("late.txt", "late"), arrayBuffer: () => late.promise });
  dispose();
  late.resolve(new TextEncoder().encode("late correction").buffer);
  await loading;
  expect(input.text()).toBe("new correction");
  expect(input.metadata().name).toBe("new.txt");
});
