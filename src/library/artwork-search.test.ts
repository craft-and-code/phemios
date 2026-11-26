import { expect, it } from "vitest";
import { artistArtworkRequest } from "./artwork-search";
it.each(["portrait", "banner", "background"] as const)(
  "requests only the %s family for the selected artist",
  (family) => {
    const request = artistArtworkRequest("Example", family);
    expect(request.targets).toEqual(["Example"]);
    expect(request.full).toBe(true);
    expect(request).not.toHaveProperty("again");
    if (family === "portrait") {
      expect(request.portraits).toBe(true);
      expect(request.fanart).not.toBe(true);
      expect(request.covers).not.toBe(true);
      return;
    }
    expect(request.fanart).toBe(true);
    for (const other of [
      "logo",
      "label_logo",
      "portrait",
      "banner",
      "background",
      "album_cover",
      "cdart",
    ])
      expect(request[`no_${other}`]).toBe(other !== family);
    expect(request.banners).toBe(family === "banner");
  },
);
