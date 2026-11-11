import { expect, it } from "vitest";
import { shareCardText } from "./share-card";
it("shares only visible music metadata, with no source image URL or account data", () => {
  expect(
    shareCardText({
      title: "Northern Lights",
      artist: "Example",
      album: "Horizons",
      image: "https://private.invalid/artwork?token=secret",
    }),
  ).toBe("Northern Lights · Example · Horizons");
});
