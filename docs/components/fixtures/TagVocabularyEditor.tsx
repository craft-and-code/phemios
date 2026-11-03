import { createMemo, createSignal } from "solid-js";
import { TagVocabularyView } from "../../../src/components/TagVocabularyView";
import { TagInput } from "../../../src/components/TagInput";
import { createTagPreferences, suggestionVocabulary } from "../../../src/library/tag-preferences";
import type { AccountSession } from "../../../src/library/server";
/** Actual settings and token editor share an in-memory owner-scoped preference store. */
export function TagVocabularyEditor() {
  let raw: string | null = null;
  const prefs = createTagPreferences({
    getItem: () => raw,
    setItem: (_key, value) => {
      raw = value;
    },
  });
  const initial: AccountSession = {
    server: "https://music.example",
    account: { id: "one", username: "Listener", role: "user" },
  };
  const [owner, setOwner] = createSignal(initial),
    [tags, setTags] = createSignal<string[]>([]);
  const vocabulary = [
    "Tag 10",
    "Tag 2",
    "Album",
    "Live",
    "Ambient",
    "Metal",
    "Rock",
    "Jazz",
    "Folk",
    "Classical",
    "Blues",
    "Electro",
  ];
  prefs.order(initial, vocabulary);
  const ordered = createMemo(() => suggestionVocabulary(vocabulary, prefs.entries(), owner()));
  return (
    <>
      <TagVocabularyView
        tags={ordered()}
        identity={owner()}
        onOrder={(order) => prefs.order(owner(), order)}
        onExclude={(tag) => prefs.update(owner(), tag, true)}
      />
      <TagInput
        value={tags()}
        vocabulary={ordered()}
        disabled={false}
        resetKey={owner().account.id}
        onChange={setTags}
        onPending={() => {}}
        onRead={() => {}}
      />
      <output aria-label="Tag order">{JSON.stringify(ordered())}</output>
      <button
        onClick={() => {
          setOwner({ ...initial, account: { ...initial.account, id: "two" } });
          setTags([]);
        }}
      >
        Change fixture owner
      </button>
    </>
  );
}
