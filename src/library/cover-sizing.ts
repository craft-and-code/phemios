import { batch, createSignal, type Accessor } from "solid-js";

export const catalogueCoverSections = [
  "albums",
  "boxsets",
  "compilations",
  "genres",
  "composers",
] as const;
export const coverSections = [
  ...catalogueCoverSections,
  "favourites",
  "rated",
  "tags",
  "collections",
] as const;
export type CoverSection = (typeof coverSections)[number];

export interface CoverSizes {
  coverSize: number;
  coverSizesLinked: boolean;
  coverSizes: Partial<Record<CoverSection, number>>;
}

export const defaultCoverSizes: CoverSizes = {
  coverSize: 150,
  coverSizesLinked: true,
  coverSizes: {},
};

/** Bind artwork sizing to a host-owned settings store without native or account access. */
export function createCoverSizing(
  value: Accessor<CoverSizes>,
  update: (patch: Partial<CoverSizes>) => void,
) {
  const [preview, setPreview] = createSignal<{ section: CoverSection | undefined; size: number }>();
  const sizeSection = (section?: CoverSection) => (value().coverSizesLinked ? undefined : section);
  return {
    coverSizesLinked: () => value().coverSizesLinked,
    setCoverSizesLinked: (coverSizesLinked: boolean) =>
      batch(() => {
        setPreview(undefined);
        update({ coverSizesLinked });
      }),
    clearCoverSizePreview: () => setPreview(undefined),
    coverSize: (section?: CoverSection) => {
      const target = sizeSection(section);
      const draft = preview();
      if (draft && draft.section === target) return draft.size;
      return (target ? value().coverSizes[target] : undefined) ?? value().coverSize;
    },
    coverSizeDefault: (section?: CoverSection) =>
      sizeSection(section) ? value().coverSize : defaultCoverSizes.coverSize,
    previewCoverSize: (section: CoverSection | undefined, size: number) =>
      setPreview({ section: sizeSection(section), size }),
    setCoverSize: (section: CoverSection | undefined, size: number) =>
      batch(() => {
        setPreview(undefined);
        const target = sizeSection(section);
        if (!target) {
          update({ coverSize: size });
          return;
        }
        const coverSizes = { ...value().coverSizes };
        if (size === value().coverSize) delete coverSizes[target];
        else coverSizes[target] = size;
        update({ coverSizes });
      }),
  };
}
