import { expect, it } from "vitest";
import { parseRoute } from "../navigation/routes";
import {
  albumReleaseGroup,
  musicEntityLink,
  parseMusicEntity,
  parsePortraitAttribution,
} from "./music-entity";

it("keeps Commons licensing on the exact portrait file page", () => {
  const source = "https://commons.wikimedia.org/wiki/File:Portrait.jpg";
  const portrait = {
    title: "Portrait.jpg",
    author: "Photographer",
    source,
    license: "Public domain",
    license_url: `${source}#Licensing`,
  };
  expect(parsePortraitAttribution(portrait)).toEqual(portrait);
  expect(() =>
    parsePortraitAttribution({
      ...portrait,
      license_url: "https://commons.wikimedia.org/wiki/File:Unrelated.jpg#Licensing",
    }),
  ).toThrow();
});

it("preserves local movement and contributor links while rejecting cross-library rows", () => {
  const reference = "work:@phemios/local/parent";
  const row = { reference: "work:@phemios/local/movement", title: "Andante", detail: "" };
  const card = {
    reference,
    title: "Suite",
    mbid: null,
    groups: [{ kind: "movements", total: 1, items: [row] }],
  };
  expect(parseMusicEntity(card, reference)).toEqual(card);
  expect(parseRoute(musicEntityLink(row.reference))).toEqual({
    kind: "work",
    reference: row.reference,
  });
  expect(parseRoute(musicEntityLink("artist:@phemios/local/mbid:person", "contributor")).kind).toBe(
    "contributor",
  );
  expect(() =>
    parseMusicEntity(
      {
        ...card,
        groups: [{ kind: "movements", total: 1, items: [{ ...row, reference: "work:foreign" }] }],
      },
      reference,
    ),
  ).toThrow();
});
it("keeps an album group on the same engine", () => {
  const reference = "release:@phemios/local/album";
  expect(
    albumReleaseGroup(
      { reference, release_group: "release_group:@phemios/local/group" },
      reference,
    ),
  ).toBe("release_group:@phemios/local/group");
  expect(
    albumReleaseGroup({ reference, release_group: "release_group:foreign" }, reference),
  ).toBeUndefined();
});

it("keeps member participations on the same library and requested page", () => {
  const reference = "artist:@phemios/local/member";
  const row = {
    kind: "album",
    reference: "release:@phemios/local/album",
    title: "Horizons",
    detail: "1987",
  };
  const card = {
    reference,
    artist: reference,
    title: "Member",
    mbid: null,
    groups: [],
    participations: { offset: 50, limit: 50, total: 51, items: [row] },
  };
  expect(parseRoute(musicEntityLink(reference, "participations"))).toEqual({
    kind: "participations",
    reference,
  });
  expect(parseMusicEntity(card, reference, 50)).toEqual(card);
  expect(() => parseMusicEntity(card, reference, 0)).toThrow();
  expect(() =>
    parseMusicEntity(
      {
        ...card,
        participations: {
          ...card.participations,
          items: [{ ...row, reference: "release:foreign" }],
        },
      },
      reference,
      50,
    ),
  ).toThrow();
});

it("accepts complete revision-bound later groups and refuses partial or cross-source pages", () => {
  const reference = "work:@phemios/local/main";
  const page = {
    kind: "movements",
    offset: 100,
    limit: 100,
    revision: "0123456789abcdef",
    total: 101,
    items: [{ reference: "work:@phemios/local/end", title: "Finale", detail: "" }],
  };
  const card = { reference, title: "Suite", mbid: null, groups: [page] };
  expect(parseMusicEntity(card, reference).groups[0]?.offset).toBe(100);
  for (const change of [
    { offset: undefined },
    { limit: 50 },
    { revision: "bad" },
    { items: [] },
    { items: [{ ...page.items[0], reference: "work:@phemios/server/end" }] },
  ])
    expect(() =>
      parseMusicEntity({ ...card, groups: [{ ...page, ...change }] }, reference),
    ).toThrow();
});
