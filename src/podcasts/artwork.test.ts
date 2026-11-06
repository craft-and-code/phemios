import { expect, it } from "vitest";
import { podcastArtworkUrl } from "./artwork";
it("requests a sharper Apple thumbnail while keeping its original format and query", () => {
  expect(
    podcastArtworkUrl("https://is1-ssl.mzstatic.com/image/thumb/Example/100x100bb-60.jpg?l=fr"),
  ).toBe("https://is1-ssl.mzstatic.com/image/thumb/Example/600x600bb-60.jpg?l=fr");
});
it("preserves large images, other hosts and opaque publisher image paths", () => {
  for (const value of [
    "https://is1-ssl.mzstatic.com/image/1400x1400bb.jpg",
    "https://example.org/100x100bb.jpg",
    "https://user:secret@is1-ssl.mzstatic.com/100x100bb.jpg",
    "https://is1-ssl.mzstatic.com:8443/100x100bb.jpg",
    "https://mzstatic.com.example.org/100x100bb.jpg",
    "https://is1-ssl.mzstatic.com/original.jpg",
    "data:image/svg+xml,fixture",
  ])
    expect(podcastArtworkUrl(value)).toBe(value);
});
