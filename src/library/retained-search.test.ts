import { createRoot, createSignal } from "solid-js";
import { expect, it } from "vitest";
import { createRetainedSearch } from "./retained-search";
it("keeps a submitted form and confirmed window after its first consumer is disposed", () => {
  let dispose = () => {};
  const state = createRoot((end) => {
    dispose = end;
    return createRetainedSearch(() => "alice-session");
  });
  state.setCriteria((old) => ({ ...old, text: { artist: "Echo" } }));
  state.setSubmitted({ expression: "artist:Echo" });
  state.setOffset(50);
  const result = { items: [], total: 51, unavailable: [] };
  state.remember(state.scope(), "artist:Echo", 50, result);
  createRoot((end) => {
    expect(state.cached("artist:Echo", 50)).toBe(result);
    end();
  });
  createRoot((end) => {
    expect(state.criteria().text.artist).toBe("Echo");
    expect(state.submitted()?.expression).toBe("artist:Echo");
    expect(state.offset()).toBe(50);
    expect(state.cached("artist:Echo", 50)).toBe(result);
    end();
  });
  dispose();
});
it("clears the private form on account/session/epoch replacement and rejects late windows", () => {
  let dispose = () => {};
  const model = createRoot((end) => {
    dispose = end;
    const [scope, setScope] = createSignal("alice:session1:epoch1");
    return { setScope, state: createRetainedSearch(scope) };
  });
  const state = model.state;
  state.setCriteria((old) => ({ ...old, text: { note: "private" } }));
  state.setSubmitted({ expression: "note:private" });
  state.setOffset(50);
  state.remember(state.scope(), "note:private", 50, { items: [], total: 9, unavailable: [] });
  model.setScope("bob:session1:epoch1");
  expect(state.cached("note:private", 50)).toBeUndefined();
  expect(state.criteria().text).toEqual({});
  expect(state.submitted()).toBeUndefined();
  expect(state.offset()).toBe(0);
  state.remember("alice:session1:epoch1", "note:private", 50, {
    items: [],
    total: 99,
    unavailable: [],
  });
  expect(state.cached("note:private", 50)).toBeUndefined();
  model.setScope("alice:session2:epoch1");
  expect(state.cached("note:private", 50)).toBeUndefined();
  dispose();
});

it("explicitly resubmits the same query with a fresh window while route consumers retain confirmed data", () => {
  createRoot((dispose) => {
    const state = createRetainedSearch(() => "alice:session1:epoch1");
    state.setCriteria((old) => ({ ...old, text: { artist: "Echo" } }));
    state.setSubmitted({ expression: "artist:Echo" });
    const first = { items: [], total: 1, unavailable: [] };
    state.remember(state.scope(), "artist:Echo", 0, first);
    createRoot((end) => {
      expect(state.cached("artist:Echo", 0)).toBe(first);
      end();
    });
    state.submit("artist:Echo");
    expect(state.criteria().text.artist).toBe("Echo");
    expect(state.cached("artist:Echo", 0)).toBeUndefined();
    expect(state.submitted()?.expression).toBe("artist:Echo");
    const refreshed = { items: [], total: 2, unavailable: [] };
    state.remember(state.scope(), "artist:Echo", 0, refreshed);
    expect(state.cached("artist:Echo", 0)).toBe(refreshed);
    state.reset();
    expect(state.cached("artist:Echo", 0)).toBeUndefined();
    expect(state.criteria().text).toEqual({});
    dispose();
  });
});
it("keeps the form when a public snapshot recomputes an identical owner/session/epoch key", () => {
  let dispose = () => {};
  const view = createRoot((end) => {
    dispose = end;
    const [snapshot, setSnapshot] = createSignal({ owner: "alice", session: 1, epoch: 42 });
    const state = createRetainedSearch(() => JSON.stringify(snapshot()));
    return { state, setSnapshot };
  });
  view.state.setCriteria((old) => ({ ...old, text: { tag: "music" } }));
  view.state.setSubmitted({ expression: "tag:music" });
  const result = { items: [], total: 1, unavailable: [] };
  view.state.remember(view.state.scope(), "tag:music", 0, result);
  view.setSnapshot({ owner: "alice", session: 1, epoch: 42 });
  expect(view.state.criteria().text.tag).toBe("music");
  expect(view.state.cached("tag:music", 0)).toBe(result);
  view.setSnapshot({ owner: "alice", session: 1, epoch: 43 });
  expect(view.state.criteria().text).toEqual({});
  expect(view.state.cached("tag:music", 0)).toBeUndefined();
  dispose();
});
it("refuses an earlier query or page completing after the currently confirmed selection", () => {
  createRoot((dispose) => {
    const state = createRetainedSearch(() => "alice:session1:epoch1");
    state.setSubmitted({ expression: "artist:Alpha" });
    const scope = state.scope();
    state.setSubmitted({ expression: "artist:Beta" });
    const latest = { items: [], total: 2, unavailable: [] };
    state.remember(scope, "artist:Beta", 0, latest);
    state.remember(scope, "artist:Alpha", 0, { items: [], total: 1, unavailable: [] });
    expect(state.cached("artist:Beta", 0)).toBe(latest);
    state.setOffset(50);
    const page = { items: [], total: 52, unavailable: [] };
    state.remember(scope, "artist:Beta", 50, page);
    state.remember(scope, "artist:Beta", 0, latest);
    expect(state.cached("artist:Beta", 50)).toBe(page);
    dispose();
  });
});

it("refuses an old request completing after an explicit refresh of identical criteria", () => {
  createRoot((dispose) => {
    const state = createRetainedSearch(() => "alice:session1:epoch1");
    state.submit("favourite:true");
    const firstRequest = state.submitted()!;
    state.submit("favourite:true");
    const refreshedRequest = state.submitted()!;
    const refreshed = { items: [], total: 2, unavailable: [] };
    state.remember(state.scope(), "favourite:true", 0, refreshed, refreshedRequest);
    state.remember(
      state.scope(),
      "favourite:true",
      0,
      { items: [], total: 1, unavailable: [] },
      firstRequest,
    );
    expect(state.cached("favourite:true", 0)).toBe(refreshed);
    dispose();
  });
});

it("retains an editable collection across route disposal, restores its draft and clears owner-private rules on scope replacement", () => {
  return createRoot((dispose) => {
    const [scope, setScope] = createSignal("alice:session:epoch");
    const state = createRetainedSearch(scope);
    // Consume the initial effect before opening a route, as the mounted library provider does.
    return Promise.resolve().then(() => {
      const initial = {
        expression: "genre:Jazz",
        document: {
          version: 1 as const,
          root: { kind: "term" as const, field: "genre", operator: "contains", value: "Jazz" },
        },
        fields: [{ name: "genre", operators: ["contains"] }],
        browse_views: [],
      };
      const target = {
        row: {
          id: `collection-${"a".repeat(64)}`,
          name: "Evening",
          expression: "genre:Jazz",
          kind: "smart" as const,
          revision: "b".repeat(32),
          can_restore_rule: false,
        },
        name: "Evening",
        source: "local" as const,
        owner: {} as import("./server").AccountSession,
      };
      state.editCollection(target, initial);
      state.setRule({ ...initial.document.root, value: "Classical" });
      createRoot((end) => {
        expect(state.collection()?.target).toBe(target);
        expect(state.projection()?.document.root).toMatchObject({ value: "Classical" });
        end();
      });
      state.resetCollectionDraft();
      expect(state.projection()?.document).toEqual(initial.document);
      expect(state.collection()?.target).toBe(target);
      setScope("bob:session:epoch");
      expect(state.collection()).toBeUndefined();
      expect(state.projection()).toBeUndefined();
      dispose();
    });
  });
});

it("keeps visual search bound to its engine and retires it when the account changes", async () => {
  await createRoot(async (dispose) => {
    const [scope, setScope] = createSignal("alice"),
      state = createRetainedSearch(scope);
    await Promise.resolve();
    const owner = {} as import("./server").AccountSession;
    const projection = {
      expression: '""',
      document: { version: 1 as const, root: { kind: "all" as const } },
      fields: [],
      browse_views: [],
    };
    state.startVisual(projection, "local", owner);
    expect(state.collection()).toBeUndefined();
    expect(state.visualScope()).toEqual({ source: "local", owner });
    state.setRule({ kind: "term", field: "genre", operator: "contains", value: "Rock" });
    expect(state.projection()?.document.root).toMatchObject({ value: "Rock" });
    setScope("bob");
    expect(state.visualScope()).toBeUndefined();
    expect(state.projection()).toBeUndefined();
    dispose();
  });
});

it("keeps criteria and pagination while rejecting stale result windows after a catalogue publication", () => {
  createRoot((dispose) => {
    const [revision, publish] = createSignal("1");
    const state = createRetainedSearch(() => "alice", revision);
    state.setCriteria((criteria) => ({ ...criteria, text: { artist: "Echo" } }));
    state.submit("artist:Echo");
    state.setOffset(50);
    const previous = state.scope();
    const result = { items: [], total: 55, unavailable: [] };
    state.remember(previous, "artist:Echo", 50, result);
    expect(state.cached("artist:Echo", 50)).toBe(result);
    publish("2");
    expect(state.criteria().text.artist).toBe("Echo");
    expect(state.submitted()?.expression).toBe("artist:Echo");
    expect(state.offset()).toBe(50);
    state.remember(previous, "artist:Echo", 50, result);
    expect(state.cached("artist:Echo", 50)).toBeUndefined();
    dispose();
  });
});
