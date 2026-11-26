import { expect, it } from "vitest";
import { defaultParentalPolicy } from "./parental-controls";
import { changeParentalContent, parentalContent, parentalContentLabel } from "./parental-content";
it("keeps selected artists, editions and track placements distinct and individually removable", () => {
  let policy = {
    ...defaultParentalPolicy("UTC"),
    blocked_albums: [],
    blocked_tracks: [],
  } as ReturnType<typeof defaultParentalPolicy>;
  for (const ref of ["artist:example", "release:edition", "track:/music/song.flac"])
    policy = changeParentalContent(policy, ref, true);
  policy = changeParentalContent(policy, "track:/music/song.flac", true);
  expect(parentalContent(policy)).toEqual([
    "artist:example",
    "release:edition",
    "track:/music/song.flac",
  ]);
  expect(policy.blocked_albums).toEqual(["release:edition"]);
  expect(changeParentalContent(policy, "track:/music/song.flac", false).blocked_tracks).toEqual([]);
  expect(policy.blocked_artists).toEqual(["artist:example"]);
});
it("rejects unsupported entities, qualified references and old-engine unsupported track restrictions", () => {
  const policy = defaultParentalPolicy("UTC");
  for (const ref of ["track:@phemios/local/1", "radio:1", "release:", "recording:1"])
    expect(() => changeParentalContent(policy, ref, true)).toThrow();
  expect(() => changeParentalContent(policy, "track:1", true)).toThrow(/Aède/);
});

it("labels existing restrictions from their source without inspecting foreign references", () => {
  const artists = [
    { reference: "artist:@phemios/server/example", name: "Foreign" },
    { reference: "artist:@phemios/local/example", name: "Local artist" },
  ];
  const albums = [
    { reference: "release:@phemios/server/example", title: "Foreign album" },
    { reference: "release:@phemios/local/example", title: "Local album" },
  ];
  expect(parentalContentLabel("artist:example", "local", artists, albums)).toBe("Local artist");
  expect(parentalContentLabel("release:example", "local", artists, albums)).toBe("Local album");
  expect(parentalContentLabel("track:missing", "local", artists, albums)).toBe("track:missing");
});
