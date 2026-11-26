import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import {
  editionChoices,
  readPreferredEdition,
  savePreferredEdition,
} from "../library/preferred-edition";
import { PreferredEditionView } from "./PreferredEditionView";
import { AlbumEditionComparison } from "./AlbumEditionComparison";
import { ActionButton } from "./ActionButton";
import { referenceSource } from "../library/sources";
import { t } from "../i18n";
import { Feedback } from "./Feedback";
/** The preference is private to this exact login/source and never mutates displayed album facts. */
export function AlbumPreferredEdition(props: {
  reference: string;
  onOpen: (reference: string) => void;
}) {
  const library = useLibrary();
  const scope = createMemo(() => {
    const reference = props.reference,
      owner = library.sessionFor(reference);
    return owner ? { reference, owner, policy: library.parental.viewScope() } : false;
  });
  const read = createDiagnosticRead(scope, ({ reference, owner }) =>
    readPreferredEdition(reference, owner),
  );
  const [pending, setPending] = createSignal(false),
    [error, setError] = createSignal("");
  const [comparisonScope, setComparisonScope] =
    createSignal<Exclude<ReturnType<typeof scope>, false>>();
  const disabled = () => {
    const held = scope();
    return !held || pending() || !["user", "admin"].includes(held.owner.account.role);
  };
  const canCompare = () =>
    !!read.current()?.comparison_available && read.current()!.items.length > 1;
  const comparing = () => canCompare() && comparisonScope() === scope();
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  createEffect(() => {
    scope();
    setPending(false);
    setError("");
    setComparisonScope(undefined);
  });
  async function choose(value: string) {
    const held = scope();
    if (!held || disabled()) return;
    setPending(true);
    setError("");
    try {
      const confirmed = await savePreferredEdition(held.reference, value || null, held.owner);
      if (!alive || scope() !== held) return;
      read.acceptWrite(held, confirmed);
      await library.refreshAnnotations(referenceSource(held.reference));
      await library.refreshPreferredCovers(referenceSource(held.reference));
      if (!alive || scope() !== held) return;
      if (confirmed.preferred && confirmed.preferred !== held.reference)
        props.onOpen(confirmed.preferred);
    } catch (failure) {
      if (alive && scope() === held) setError(String(failure));
    } finally {
      if (alive && scope() === held) setPending(false);
    }
  }
  return (
    <>
      <Show when={read.current()?.items && read.current()!.items.length > 1}>
        <PreferredEditionView
          value={read.current()?.conflict ? "" : (read.current()?.preferred ?? props.reference)}
          conflict={read.current()?.conflict ?? false}
          options={editionChoices(read.current()!)}
          disabled={disabled()}
          onChange={(value) => void choose(value)}
          comparison={
            canCompare() ? (
              <ActionButton
                type="button"
                icon="edition-compare"
                aria-haspopup="dialog"
                onClick={(event) => {
                  const held = scope();
                  if (!held) return;
                  event.currentTarget.focus();
                  setComparisonScope(held);
                }}
              >
                {t("Comparer les éditions")}
              </ActionButton>
            ) : undefined
          }
        />
      </Show>
      <Show when={comparing() && scope()}>
        {(held) => (
          <AlbumEditionComparison
            choice={read.current()!}
            owner={held().owner}
            disabled={disabled()}
            error={error()}
            onPrefer={(value) => void choose(value)}
            onClose={() => setComparisonScope(undefined)}
          />
        )}
      </Show>
      <Feedback error persistent message={error() || read.error()} />
    </>
  );
}
