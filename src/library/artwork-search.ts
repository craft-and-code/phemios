import type { EnrichmentOptions } from "./enrichment";
/** Scope existing enrichment to one artist and only the requested artwork family. */
export function artistArtworkRequest(
  name: string,
  family: "portrait" | "banner" | "background",
): EnrichmentOptions {
  if (family === "portrait") return { targets: [name], portraits: true, full: true, yes: true };
  return {
    targets: [name],
    fanart: true,
    full: true,
    banners: family === "banner",
    no_logo: true,
    no_label_logo: true,
    no_portrait: true,
    no_banner: family !== "banner",
    no_background: family !== "background",
    no_album_cover: true,
    no_cdart: true,
    yes: true,
  };
}
