import { expect, it } from "vitest";
import {
  parseArtistActivity,
  artistActivityLabel,
  artistDateLabels,
  artistTypeLabel,
} from "./artist-activity";
const data = {
  active: true,
  kind: "Group",
  source: "musicbrainz",
  source_id: "11111111-1111-4111-8111-111111111111",
  fetched_at: 123,
};
it("keeps active, inactive, unknown and person life spans distinct", () => {
  expect(artistActivityLabel(parseArtistActivity(data))).toBe("Actif");
  expect(artistActivityLabel(parseArtistActivity({ ...data, active: false }))).toBe("Inactif");
  expect(artistActivityLabel(parseArtistActivity({ ...data, active: null }))).toBe(
    "Activité inconnue",
  );
  expect(artistActivityLabel(undefined)).toBe("Activité inconnue");
  expect(artistActivityLabel(parseArtistActivity({ ...data, kind: "Person", active: false }))).toBe(
    "Décédé",
  );
});
it("refuses malformed activity without coercing a string or number to a boolean", () => {
  for (const patch of [
    { active: "false" },
    { active: 0 },
    { source: "untrusted" },
    { kind: [] },
    { kind: "Group\n" },
    { source_id: {} },
    { fetched_at: -1 },
    { fetched_at: 1e20 },
  ])
    expect(() => parseArtistActivity({ ...data, ...patch })).toThrow();
  expect(parseArtistActivity(null)).toBeUndefined();
});

it("retains source dates and website while accepting legacy activity snapshots", () => {
  expect(
    parseArtistActivity({
      ...data,
      began: "1947-04-10",
      ended: "2024-05-11",
      homepage: "https://example.org/",
    }),
  ).toMatchObject({ began: "1947-04-10", ended: "2024-05-11", homepage: "https://example.org/" });
  expect(parseArtistActivity(data)?.began).toBeUndefined();
  expect(() => parseArtistActivity({ ...data, began: 42 })).toThrow();
  expect(() => parseArtistActivity({ ...data, homepage: "https://example.org/\n" })).toThrow();
});

it("labels person dates as birth and death instead of formation or disbanding", () => {
  expect(artistDateLabels("Person")).toEqual(["Naissance", "Décès"]);
  expect(artistDateLabels("Group")).toEqual(["Formation", "Séparation"]);
  expect(artistTypeLabel("Person")).toBe("Personne");
  expect(artistTypeLabel("Orchestra")).toBe("Orchestre");
  expect(artistDateLabels(null)).toEqual(["Début", "Fin"]);
  expect(artistActivityLabel({ ...parseArtistActivity(data)!, active: null, ended: "2020" })).toBe(
    "Activité inconnue",
  );
});
