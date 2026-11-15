import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js";
import { t } from "../i18n";
import { createDiagnosticRead } from "./diagnostic-read";
import { searchEngines, type GlobalReply, type SearchOwner } from "./global-search";
import { isRelationReference, relationKind, relationsLink } from "./relation-browser";
import { sourceLabel } from "./sources";

/** The picker searches the active catalogues and retires results as soon as the term changes. */
export function createRelationSearch(
  availableOwners: () => readonly SearchOwner[],
  request: Parameters<typeof searchEngines>[1],
  visibility: () => string = () => "",
  active: () => boolean = () => true,
) {
  const owners = createMemo(availableOwners, undefined, {
    equals: (before, after) =>
      before.length === after.length &&
      before.every(
        (row, i) => row.source === after[i]?.source && row.session === after[i]?.session,
      ),
  });
  const [draft, setDraft] = createSignal({ text: "", owners: owners() });
  const query = () => (draft().owners === owners() ? draft().text : "");
  const term = () => query().trim();
  const [ready, setReady] = createSignal("");
  const inputError = () => {
    if (new TextEncoder().encode(term()).length > 512)
      return t("Cette recherche dépasse la longueur autorisée.");
    if (!owners().length) return t("Connectez Aède pour lancer la recherche.");
    return "";
  };
  createEffect(
    on(term, (value) => {
      if (!value) {
        setReady("");
        return;
      }
      const timer = setTimeout(() => setReady(value), 250);
      onCleanup(() => clearTimeout(timer));
    }),
  );
  const scope = createMemo(() => {
    const query = term();
    return active() && query && query === ready() && !inputError()
      ? { query, owners: owners(), visibility: visibility() }
      : false;
  });
  const [partial, setPartial] = createSignal<{
    scope: ReturnType<typeof scope>;
    data: GlobalReply;
  }>();
  const read = createDiagnosticRead(scope, (input, admission) => {
    setPartial(undefined);
    return searchEngines(
      { ...input, kind: "all", offset: 0, limit: 4 },
      request,
      admission.current,
      (data) => {
        if (admission.current()) setPartial({ scope: input, data });
      },
    );
  });
  const answer = () => {
    const progress = partial();
    return progress && progress.scope === scope() ? progress.data : read.current();
  };
  const groups = createMemo(() =>
    (answer()?.sources ?? []).flatMap(({ source, groups }) =>
      Object.entries(groups).flatMap(([kind, page]) =>
        kind === "collections" ? [] : [{ source, page }],
      ),
    ),
  );
  const results = createMemo(() =>
    groups().flatMap(({ source, page }) =>
      page.items.flatMap(({ reference, title, detail }) =>
        reference && isRelationReference(reference)
          ? [
              {
                href: relationsLink(reference),
                label: [
                  title,
                  relationKind(reference),
                  detail,
                  owners().length > 1 && sourceLabel(source),
                ]
                  .filter(Boolean)
                  .join(" · "),
              },
            ]
          : [],
      ),
    ),
  );
  return {
    query,
    setQuery: (text: string) => setDraft({ text, owners: owners() }),
    submit() {
      if (term() === ready()) void read.refetch();
      else setReady(term());
    },
    results,
    truncated: () => groups().some(({ page }) => page.total > page.items.length),
    loading: () => Boolean(term() && !inputError() && (term() !== ready() || read.loading())),
    error: () => inputError() || read.error() || (answer()?.errors ?? []).join(" · "),
  };
}
