import { expect, it } from "vitest";
import { groupAlbumEditions } from "./group-album-editions";
import type { Album } from "./types";
import type { Annotation } from "./server";
const row = (reference: string, editionGroup?: string): Album => ({
  reference,
  title: "Same title",
  artist: null,
  year: null,
  tags: [],
  compilation: false,
  ...(editionGroup ? { editionGroup } : {}),
});
it("groups known editions within their source and keeps independent albums with the same title", () => {
  const a = row("release:a", "group"),
    b = row("release:b", "group"),
    other = row("release:c"),
    local = row("release:@phemios/local/a", "group");
  const preferred: Annotation = {
    reference: b.reference,
    preferred_edition: true,
    loved: false,
    rating: null,
    note: null,
    tags: [],
  };
  expect(groupAlbumEditions([a, b, other, local], { [b.reference]: preferred })).toEqual([
    b,
    other,
    local,
  ]);
  expect(groupAlbumEditions([a, b], {})).toEqual([a]);
  expect(
    groupAlbumEditions([a, b], {
      [a.reference]: { ...preferred, reference: a.reference },
      [b.reference]: preferred,
    }),
  ).toEqual([a]);
});
