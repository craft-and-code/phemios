import { expect, test } from "vitest";
import { parseRoute } from "../navigation/routes";
import { tidalAlbumEmbed, tidalAlbumRoute } from "./tidal-embed";

test("TIDAL album routes resolve to a fixed official player and reject arbitrary URLs", () => {
  const id = "4051023";
  expect(parseRoute(tidalAlbumRoute(id)!)).toEqual({
    kind: "section",
    section: "streaming",
    tidalAlbum: id,
  });
  expect(tidalAlbumEmbed(id)).toBe("https://embed.tidal.com/albums/4051023");
  for (const invalid of ["0", "0/2", "https://external.invalid", "123?x=1", "123#frag", "１２３"]) {
    expect(tidalAlbumEmbed(invalid)).toBeUndefined();
    expect(parseRoute(`#/streaming?album=${encodeURIComponent(invalid)}`)).toEqual({
      kind: "not-found",
    });
  }
  expect(parseRoute("#/streaming?album=42&album=43")).toEqual({ kind: "not-found" });
});
