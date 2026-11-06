import { expect, it } from "vitest";
import { discogsCdOffers, parseAlbumEdition } from "./album-edition";

it("prefills CD offers by title and uses the system country only when explicit", () => {
  const offers = (language: string) =>
    new URL(discogsCdOffers("A + B", "Camille", [language])).searchParams;
  expect(offers("fr-FR").get("q")).toBe("A + B Camille");
  expect(offers("fr-FR").get("format")).toBe("CD");
  expect(offers("fr-FR").get("ships_from")).toBe("France");
  expect(offers("en-US").get("ships_from")).toBe("United States");
  expect(offers("fr").get("ships_from")).toBeNull();
});

const reference = "release:example";
const edition = {
  date: "2018-03-14",
  first_release: { date: "1981-07", source: "musicbrainz" },
  media: "CD",
  catalog_number: "HC-102",
  barcode: null,
  release_mbid: "11111111-1111-4111-8111-111111111111",
  release_group_mbid: null,
  credits: [{ role: "producer", name: "Morgan", source: "tags", reference: "artist:local" }],
  external_credits: [],
  credit_status: "waiting",
};

it("keeps the original release, edition date and credit status separate", () => {
  expect(parseAlbumEdition({ reference, edition }, reference)).toEqual(edition);
  expect(parseAlbumEdition({ reference }, reference)).toBeUndefined();
});
it("rejects a response for a different edition or malformed metadata and credits", () => {
  expect(() => parseAlbumEdition({ reference, edition }, "release:other")).toThrow();
  for (const broken of [
    { date: 2018 },
    { first_release: { date: "1981", source: null } },
    { credits: [{ role: "producer" }] },
    { external_credits: "credit" },
    { credit_status: "unknown" },
  ]) {
    expect(() =>
      parseAlbumEdition({ reference, edition: { ...edition, ...broken } }, reference),
    ).toThrow();
  }
});

it("keeps every artist link in the album edition's source", () => {
  const reference = "release:@phemios/local/example";
  const local = { ...edition.credits[0]!, reference: "artist:@phemios/local/morgan" };
  const external = {
    ...local,
    source: "musicbrainz",
    artist_mbid: "",
    fetched_at: 0,
    attributes: [],
    role_id: null,
    relation_id: null,
    work: null,
  };
  const detail = {
    reference,
    edition: { ...edition, credits: [local], external_credits: [external] },
  };
  expect(parseAlbumEdition(detail, reference)?.external_credits).toEqual([external]);
  for (const field of ["credits", "external_credits"] as const) {
    const mixed = {
      ...detail,
      edition: {
        ...detail.edition,
        [field]: [{ ...detail.edition[field][0], reference: "artist:remote" }],
      },
    };
    expect(() => parseAlbumEdition(mixed, reference)).toThrow("Crédit Aède invalide.");
  }
});
