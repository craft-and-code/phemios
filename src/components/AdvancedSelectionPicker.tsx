import { AdvancedSelectionView } from "./AdvancedSelectionView";
import { appendRuleSelection, trackReferenceRule } from "../library/rule-selection";
import { createSignal, createMemo, createEffect, onCleanup } from "solid-js";
import { LibrarySelectionPicker } from "./LibrarySelectionPicker";
import { TrackQueuePicker } from "./TrackQueuePicker";
import { queueTrackArtwork } from "./CatalogueArtwork";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { engineReference, referenceSource, type SourceId } from "../library/sources";
import type { AccountSession } from "../library/server";
import { projectRule, type RuleNode } from "../library/query-editor";
import { readCollectionSummary } from "../library/collection-content";
import { readLibrarySelection } from "../library/selection-read";
import type { QueueSearchItem } from "../library/queue-search";
/** Select stable catalogue entities; snapshot collection rules through Aède's existing compiler. */
export function AdvancedSelectionPicker(props: {
  source: SourceId;
  owner: AccountSession;
  value: RuleNode;
  disabled: boolean;
  onChange: (value: RuleNode) => void;
}) {
  const library = useLibrary(),
    [selected, setSelected] = createSignal<{ key: string; title: string; node: RuleNode }[]>([]),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  const scope = createMemo(() => ({ source: props.source, owner: props.owner }));
  let epoch = 0,
    alive = true;
  onCleanup(() => {
    alive = false;
    epoch++;
  });
  createEffect(() => {
    scope();
    epoch++;
    setSelected([]);
    setBusy(false);
    setError("");
  });
  function remember(key: string, title: string, node: RuleNode) {
    setSelected((rows) => [...rows.filter((row) => row.key !== key), { key, title, node }]);
  }
  async function choose(item: QueueSearchItem) {
    if (busy() || props.disabled) return;
    const held = scope(),
      ticket = ++epoch;
    const current = () =>
      alive &&
      scope() === held &&
      epoch === ticket &&
      (held.source === "local" ? library.localSession() : library.serverSession()) === held.owner;
    setBusy(true);
    setError("");
    try {
      let node: RuleNode | undefined;
      if (item.reference)
        node = {
          kind: "term",
          field: "member",
          operator: "is",
          value: engineReference(item.reference, held.source),
        };
      else {
        if (item.collectionId) {
          const collection = await readCollectionSummary(
            item.collectionId,
            held.source,
            held.owner,
            current,
          );
          if (!current()) return;
          if (collection?.kind === "smart") {
            const projected = await projectRule(
              { expression: collection.expression },
              held.source,
              held.owner,
              current,
            );
            // Browse filters belong to the root; snapshot them through the existing engine selection.
            if (projected?.document.root.kind !== "browse") node = projected?.document.root;
          }
        }
        if (!node) {
          const result = (await readLibrarySelection(
            item,
            held.owner,
            library.albums(),
            library.trackSources().find((s) => s.source === held.source)?.scannedAt,
            current,
            false,
            false,
          )) as { items: { reference: string }[] } | undefined;
          if (!current() || !result) return;
          const references = result.items.map((row) => row.reference);
          if (!references.length) throw Error(t("Cette sélection ne contient aucune piste."));
          node = trackReferenceRule(references, held.source);
        }
      }
      if (current() && node) remember(item.key, item.title, node);
    } catch (failure) {
      if (current()) setError(String(failure));
    } finally {
      if (current()) setBusy(false);
    }
  }
  async function apply(exclude: boolean) {
    if (!selected().length || busy() || props.disabled) return;
    const held = scope(),
      baseline = props.value,
      ticket = ++epoch;
    const current = () =>
      alive &&
      scope() === held &&
      epoch === ticket &&
      props.value === baseline &&
      (held.source === "local" ? library.localSession() : library.serverSession()) === held.owner;
    setBusy(true);
    setError("");
    try {
      const root = appendRuleSelection(
        baseline,
        selected().map((row) => row.node),
        exclude,
      );
      const compiled = await projectRule(
        { document: { version: 1, root } },
        held.source,
        held.owner,
        current,
      );
      if (compiled && current()) {
        props.onChange(compiled.document.root);
        setSelected([]);
      }
    } catch (failure) {
      if (current()) setError(String(failure));
    } finally {
      if (alive && scope() === held && epoch === ticket) setBusy(false);
    }
  }
  return (
    <AdvancedSelectionView
      selected={selected()}
      busy={busy()}
      disabled={props.disabled}
      error={error()}
      onRemove={(key) => setSelected((rows) => rows.filter((row) => row.key !== key))}
      onInclude={() => void apply(false)}
      onExclude={() => void apply(true)}
    >
      <LibrarySelectionPicker
        disabled={props.disabled || busy()}
        title={t("Choisir des éléments pour la recherche")}
        footer={t(
          "Artistes et albums conservent leur identité. Les collections et M3U fournissent leur sélection actuelle.",
        )}
        source={props.source}
        owner={props.owner}
        onSelect={(item) => void choose(item)}
        currentQueue={(disabled) => (
          <TrackQueuePicker
            search
            queue={library.player.queue()}
            canSelect={(reference) =>
              referenceSource(reference) === props.source &&
              library.sessionFor(reference) === props.owner
            }
            artwork={queueTrackArtwork}
            disabled={disabled()}
            error=""
            onAdd={(rows) => {
              const rule = trackReferenceRule(
                rows.map((row) => row.reference),
                props.source,
              );
              setError("");
              remember(
                "current-queue",
                t("Liste de lecture · {0} entrée(s)", rule.children.length),
                rule,
              );
            }}
          />
        )}
      />
    </AdvancedSelectionView>
  );
}
