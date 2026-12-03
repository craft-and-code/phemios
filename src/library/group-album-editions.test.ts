import { expect, it } from "vitest";
import { catalogAlbumEditions, groupAlbumEditions } from "./group-album-editions";
import type { Album } from "./types";
import type { Annotation } from "./server";
import { distributions } from "./distribution";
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

it("counts and bins only the displayed edition, following the preferred and separate choices", () => {
  const a = { ...row("release:a", "group"), year: 1990 },
    b = { ...row("release:b", "group"), year: 2000, discCount: 2 };
  const preferred: Annotation = {
    reference: b.reference,
    preferred_edition: true,
    loved: false,
    rating: null,
    note: null,
    tags: [],
  };
  const annotations = { [b.reference]: preferred };
  const visible = catalogAlbumEditions([a, b], "albums", annotations);
  expect(visible).toEqual([b]);
  expect(
    distributions(
      [],
      visible,
      {
        mode: "none",
        years: [0, 0],
        alphabet: [0, 26],
        query: "",
        includeUnknownYear: true,
      },
      false,
    ).years,
  ).toEqual([{ value: 2000, count: 1 }]);
  expect(catalogAlbumEditions([a, b], "boxsets", annotations)).toEqual([b]);
  expect(catalogAlbumEditions([a, b], "albums", annotations, true)).toEqual([a, b]);
  expect(catalogAlbumEditions([a, b], "albums", {})).toEqual([a]);
  for (const section of ["artists", "countries"] as const)
    expect(catalogAlbumEditions([a, b], section, annotations)).toEqual([a, b]);
});
