import type { ArtistReportEdition } from "./artist-report-editions";
export const artistReportThemes = {
  editorial: {
    paper: "#f7f3e9",
    ink: "#22201e",
    muted: "#686056",
    accent: "#bf3c2c",
    soft: "#e5ded0",
    name: "Éditorial",
    landscape: false,
  },
  nocturne: {
    paper: "#101d25",
    ink: "#f7f3e9",
    muted: "#aebfc9",
    accent: "#e9c66c",
    soft: "#223743",
    name: "Nocturne",
    landscape: false,
  },
  studio: {
    paper: "#f8f7f2",
    ink: "#172b4c",
    muted: "#5a677b",
    accent: "#315bce",
    soft: "#dfe7fa",
    name: "Studio",
    landscape: false,
  },
  panorama: {
    paper: "#f5efe8",
    ink: "#442536",
    muted: "#786570",
    accent: "#a83d5a",
    soft: "#e7d9d7",
    name: "Panorama",
    landscape: true,
  },
} as const;
export type MagazineEdition = Exclude<ArtistReportEdition, "print">;
export type ArtistReportTheme = (typeof artistReportThemes)[MagazineEdition];
