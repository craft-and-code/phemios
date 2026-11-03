import { createSignal, onCleanup, Show } from "solid-js";
import { TagInput } from "../../../src/components/TagInput";
import { annotationWriter } from "../../../src/library/annotation-writes";
import { createAnnotationTagWriter } from "../../../src/library/annotation-tag-writes";
/** Real token editor and write coordinator against a deliberately delayed in-memory account store. */
export function TagPersistence() {
  const [page, setPage] = createSignal(true),
    [stored, setStored] = createSignal<string[]>([]);
  const Editor = () => {
    let mounted = true;
    onCleanup(() => {
      mounted = false;
    });
    const [tags, setTags] = createSignal([...stored()]);
    const writer = annotationWriter({
      reference: "track:fixture",
      active: () => true,
      request: async (patch) => {
        await new Promise((resolve) => setTimeout(resolve, 40));
        setStored(patch.tags ?? []);
        return {
          reference: "track:fixture",
          annotation: {
            reference: "track:fixture",
            tags: stored(),
            loved: false,
            rating: null,
            note: "Retained note",
          },
        };
      },
      publish: () => {},
      pending: () => {},
    });
    const save = createAnnotationTagWriter({
      writer: () => writer,
      current: () => mounted,
      saved: setTags,
      failed: () => {},
    });
    return (
      <TagInput
        value={tags()}
        vocabulary={[]}
        disabled={false}
        resetKey="fixture"
        onChange={(value) => {
          setTags(value);
          void save(value);
        }}
        onPending={() => {}}
        onRead={() => {}}
      />
    );
  };
  return (
    <>
      <Show when={page()} fallback={<p>Other page</p>}>
        <Editor />
      </Show>
      <button onClick={() => setPage(!page())}>{page() ? "Leave page" : "Return to tags"}</button>
      <output aria-label="Stored tags">{stored().join(", ")}</output>
    </>
  );
}
