import editorial_cover from "../assets/artist-reports/editorial-cover.jpg?url";
import editorial_inside from "../assets/artist-reports/editorial-inside.jpg?url";
import nocturne_cover from "../assets/artist-reports/nocturne-cover.jpg?url";
import nocturne_inside from "../assets/artist-reports/nocturne-inside.jpg?url";
import studio_cover from "../assets/artist-reports/studio-cover.jpg?url";
import studio_inside from "../assets/artist-reports/studio-inside.jpg?url";
import panorama_cover from "../assets/artist-reports/panorama-cover.jpg?url";
import panorama_inside from "../assets/artist-reports/panorama-inside.jpg?url";
/** Illustrative previews are generated from the same PDF engine, never from a user’s private library. */
export const artistReportPreviews = {
  editorial: { cover: editorial_cover, inside: editorial_inside },
  nocturne: { cover: nocturne_cover, inside: nocturne_inside },
  studio: { cover: studio_cover, inside: studio_inside },
  panorama: { cover: panorama_cover, inside: panorama_inside },
} as const;
