import type { SourceId } from "./sources";
import type { AccountSession } from "./server";
import type { CollectionSearchTarget, RuleProjection, RuleNode } from "./query-editor";
import { batch, createMemo, createEffect, createSignal, on } from "solid-js";
import { blankSearch } from "./advanced-search";
import { combinedTrackReader } from "./combined-tracks";
export type SearchResult = Awaited<ReturnType<ReturnType<typeof combinedTrackReader>>>;
/** One account/session-scoped search survives route disposal; no result enters disk/public cache. */
export function createRetainedSearch(scope: () => string, publication?: () => string) {
  const identity = createMemo(scope);
  const generation = createMemo(() =>
    publication ? JSON.stringify([identity(), publication()]) : identity(),
  );
  const [criteria, setCriteria] = createSignal(blankSearch());
  const [collection, setCollection] = createSignal<{
    target: CollectionSearchTarget;
    initial: RuleProjection;
  }>();
  const [projection, setProjection] = createSignal<RuleProjection>();
  const [visualScope, setVisualScope] = createSignal<{ source: SourceId; owner: AccountSession }>();
  const [submitted, setSubmitted] = createSignal<{ expression: string }>();
  const [offset, setOffset] = createSignal(0);
  let stored:
    { scope: string; expression: string; offset: number; result: SearchResult } | undefined;
  function reset() {
    batch(() => {
      setCriteria(blankSearch());
      setCollection(undefined);
      setProjection(undefined);
      setVisualScope(undefined);
      setSubmitted(undefined);
      setOffset(0);
      stored = undefined;
    });
  }
  createEffect(on(identity, reset));
  return {
    collection,
    projection,
    visualScope,
    startVisual(value: RuleProjection, source: SourceId, owner: AccountSession) {
      batch(() => {
        setProjection(value);
        setVisualScope({ source, owner });
        setSubmitted(undefined);
        setOffset(0);
        stored = undefined;
      });
    },
    editCollection(target: CollectionSearchTarget, value: RuleProjection) {
      batch(() => {
        setCollection({ target, initial: structuredClone(value) });
        setProjection(value);
        setVisualScope({ source: target.source, owner: target.owner });
        setSubmitted(undefined);
        setOffset(0);
        stored = undefined;
      });
    },
    setRule(root: RuleNode) {
      setProjection((previous) =>
        previous ? { ...previous, document: { version: 1, root } } : previous,
      );
    },
    resetCollectionDraft() {
      const held = collection();
      if (held)
        batch(() => {
          setProjection(structuredClone(held.initial));
          setSubmitted(undefined);
          setOffset(0);
          stored = undefined;
        });
    },
    criteria,
    setCriteria,
    submitted,
    setSubmitted,
    offset,
    setOffset,
    reset,
    /** Explicit submissions refresh even unchanged criteria; remounts keep their confirmed window. */
    submit(expression: string) {
      batch(() => {
        stored = undefined;
        setSubmitted({ expression });
        setOffset(0);
      });
    },
    cached(expression: string, at: number) {
      return stored?.scope === generation() &&
        stored.expression === expression &&
        stored.offset === at
        ? stored.result
        : undefined;
    },
    remember(
      held: string,
      expression: string,
      at: number,
      result: SearchResult,
      request = submitted(),
    ) {
      if (
        held === generation() &&
        request === submitted() &&
        submitted()?.expression === expression &&
        offset() === at
      )
        stored = { scope: held, expression, offset: at, result };
    },
    scope: generation,
  };
}
