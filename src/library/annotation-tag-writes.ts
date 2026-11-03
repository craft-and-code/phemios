import type { annotationWriter } from "./annotation-writes";
/** Validated tag tokens are explicit writes, independent of an optional rich-note editor. */
export function createAnnotationTagWriter(options: {
  writer: () => ReturnType<typeof annotationWriter>;
  current: (writer: ReturnType<typeof annotationWriter>) => boolean;
  saved: (tags: string[]) => void;
  failed: (message: string) => void;
}) {
  let revision = 0;
  return async (tags: readonly string[]) => {
    const held = options.writer(),
      ticket = ++revision;
    try {
      const saved = await held.write({ tags: [...tags] });
      if (saved !== undefined && options.current(held) && ticket === revision)
        options.saved(saved?.tags ?? []);
    } catch (failure) {
      if (options.current(held) && ticket === revision)
        options.failed(failure instanceof Error ? failure.message : String(failure));
    }
  };
}
