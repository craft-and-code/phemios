import { useLibrary } from "./context";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";
import { suggestionVocabulary } from "./tag-preferences";
import { tagVocabulary } from "./tags";

/** Entity and relationship editors share the current account's tag suggestions. */
export function useAnnotationVocabulary() {
  const library = useLibrary();
  return (source: SourceId, owner: AccountSession | undefined) =>
    suggestionVocabulary(
      tagVocabulary(
        Object.values(library.annotations).filter(
          (row) => row && referenceSource(row.reference) === source,
        ),
      ),
      library.tagPreferences.entries(),
      owner,
      source,
    );
}
