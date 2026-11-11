import { createRoot } from "solid-js";
import { expect, it, vi } from "vitest";
import { createAutoEqCatalogue, parseCatalogue } from "../../packages/ui/autoeq-catalogue";
import { EqualizerController } from "../../packages/ui/equalizer-editor";
import { catalogueReply } from "./autoeq-catalogue.test-support";
import { document, view, deferred } from "./equalizer-editor.test-support";
it("catalogue controls contact nothing on mount and reset selection when the query changes", async () => {
  await createRoot(async (dispose) => {
    const request = vi.fn(async () => catalogueReply());
    const model = createAutoEqCatalogue(request);
    expect(request).not.toHaveBeenCalled();
    model.setQuery("example");
    await model.search();
    expect(request).toHaveBeenCalledWith({
      action: "autoeq_search",
      query: "example",
      offset: 0,
      refresh: false,
    });
    expect(model.page()?.records[0]?.name).toBe("Studio example");
    model.setSelected(0);
    model.setQuery("other");
    expect(model.page()).toBeNull();
    expect(model.selected()).toBeNull();
    dispose();
  });
});
it("late catalogue replies cannot restore an obsolete query or disposed component", async () => {
  const pending = deferred<string>();
  let model!: ReturnType<typeof createAutoEqCatalogue>;
  const dispose = createRoot((dispose) => {
    model = createAutoEqCatalogue(() => pending.promise);
    return dispose;
  });
  model.setQuery("old");
  const search = model.search();
  model.setQuery("new");
  pending.resolve(catalogueReply());
  await search;
  expect(model.page()).toBeNull();
  dispose();
});
it("read-only catalogue requests preserve an edited profile and do not block Apply after a network failure", async () => {
  const operate = vi.fn(async () => {
    throw Error("Network unavailable");
  });
  const commit = vi.fn();
  const model = new EqualizerController(
    {
      scope: () => "A",
      disabled: () => false,
      read: async () => document(),
      inspect: async (text, rate) => view(text, rate),
      operate,
      commit,
    },
    () => {},
  );
  await model.load();
  await model.edit((eq) => {
    eq.enabled = true;
  });
  const before = model.state.document;
  await expect(model.query({ action: "autoeq_search", query: "example" })).rejects.toThrow(
    "Network unavailable",
  );
  expect(model.state.document).toBe(before);
  expect(model.state.error).toBe("");
  expect(model.state.dirty).toBe(true);
  await model.apply();
  expect(commit).toHaveBeenCalledWith(before, document(), 48000);
});
it("retiring the renderer while a catalogue query is pending drops its reply", async () => {
  const pending = deferred<string>();
  const model = new EqualizerController(
    {
      scope: () => "A",
      disabled: () => false,
      read: async () => document(),
      inspect: async (text, rate) => view(text, rate),
      operate: () => pending.promise,
      commit: vi.fn(),
    },
    () => {},
  );
  await model.load();
  const search = model.query({ action: "autoeq_search", query: "example" });
  model.retire();
  pending.resolve(catalogueReply());
  expect(await search).toBeNull();
  expect(model.state.document).toBeNull();
  expect(model.state.busy).toBe(false);
});
it("unsupported or malformed catalogue replies are visible errors", () => {
  expect(() => parseCatalogue('{"version":99}')).toThrow("current Aède core");
  const reply = JSON.parse(catalogueReply());
  reply.catalogue.records[0].id = -1;
  expect(() => parseCatalogue(JSON.stringify(reply))).toThrow("current Aède core");
});
