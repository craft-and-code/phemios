import { createComputed, createMemo, createSignal, on, onCleanup, type Accessor } from "solid-js";
import type { Artist } from "./types";
import { biographyTarget } from "./biography-reading";
import { wikipediaArticle, type WikipediaArticle } from "../encyclopedia/wikipedia";
import type { Language } from "../i18n";
export interface RetainedBiography {
  article: WikipediaArticle;
  source: string;
}
/** One explicit attributed-title request; replacement/disposal cannot publish stale prose. */
export function createBiographyReading(
  subject: Accessor<Pick<Artist, "reference" | "biographyCredit"> | undefined>,
  request: (language: Language, title: string) => Promise<unknown>,
  cached?: (language: Language, title: string) => Promise<unknown | null>,
  retained?: RetainedBiography,
) {
  const identity = createMemo<string>((previous) => {
    const entity = subject();
    // A label can render its retained reader before its asynchronous detail arrives.
    return entity ? `${entity.reference}\0${entity.biographyCredit?.url ?? ""}` : previous;
  }, retained?.source ?? "");
  const [reading, setReading] = createSignal(
    retained && retained.source === identity() ? retained.article : undefined,
  );
  const retainedReading = createMemo(() => {
    const article = reading();
    return article ? { article, source: identity() } : undefined;
  });
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  let generation = 0;
  const reset = () => {
    generation++;
    setReading(undefined);
    setBusy(false);
    setError("");
  };
  createComputed(on(identity, reset, { defer: true }));
  onCleanup(() => {
    generation++;
  });
  const target = () => biographyTarget(subject()?.biographyCredit?.url);
  return {
    reading,
    retainedReading,
    busy,
    error,
    target,
    back: reset,
    clearError: () => setError(""),
    async open() {
      const source = target();
      if (!source || busy()) return;
      const ticket = ++generation;
      setBusy(true);
      setError("");
      try {
        const retained = cached ? await cached(source.language, source.title) : null;
        if (ticket !== generation) return;
        if (retained != null) {
          const article = wikipediaArticle(retained);
          if (article.language !== source.language) throw new Error("Réponse Wikipédia invalide.");
          setReading(article);
        }
        const article = wikipediaArticle(await request(source.language, source.title));
        if (article.language !== source.language) throw new Error("Réponse Wikipédia invalide.");
        const current = reading();
        if (
          ticket === generation &&
          (!current ||
            current.language !== article.language ||
            current.pageId !== article.pageId ||
            current.revision !== article.revision ||
            current.title !== article.title ||
            current.text !== article.text ||
            JSON.stringify(current.externalLinks) !== JSON.stringify(article.externalLinks) ||
            current.retrievedAt !== article.retrievedAt)
        )
          setReading(article);
      } catch (failure) {
        if (ticket === generation) setError(String(failure));
      } finally {
        if (ticket === generation) setBusy(false);
      }
    },
  };
}
