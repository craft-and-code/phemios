import { afterEach, expect, it } from "vitest";
import { changeLanguage } from "../i18n";
import { discLabel, hasProgrammes, missingAlbumArtist, isDisc, isFilm } from "./album-credit";

afterEach(() => changeLanguage("fr"));

it("names several artists only for a compilation, never for an unknown one", () => {
  expect(missingAlbumArtist({ compilation: true })).toBe("Artistes divers");
  expect(missingAlbumArtist({ compilation: false })).toBe("Artiste inconnu");
  expect(missingAlbumArtist({})).toBe("Artiste inconnu");
  expect(missingAlbumArtist(undefined)).toBe("Artiste inconnu");
  changeLanguage("en");
  expect(missingAlbumArtist({ compilation: false })).toBe("Unknown artist");
});

it("calls the parts of a Blu-ray programmes and keeps CDs as CDs", () => {
  expect(hasProgrammes([{ container: "bluray" }])).toBe(true);
  expect(hasProgrammes([{ container: "bluray" }, { container: "flac" }])).toBe(false);
  expect(hasProgrammes([])).toBe(false);
  expect(hasProgrammes(undefined)).toBe(false);
  expect(discLabel(2, true)).toBe("Programme 2");
  expect(discLabel(2, false)).toBe("CD 2");
  expect(discLabel(null, true)).toBe("Disque non renseigné");
});

it("offers entered names only for discs that cannot be tagged", () => {
  expect(isDisc([{ container: "BluRay" }])).toBe(true);
  expect(isDisc([{ container: "flac" }, { container: "sacd" }])).toBe(true);
  expect(isDisc([{ container: "matroska" }])).toBe(false);
  expect(isDisc(undefined)).toBe(false);
});

it("offers chapters only for Matroska and MP4 films with AC-3 sound", () => {
  expect(isFilm([{ container: "matroska", codec: "ac3" }])).toBe(true);
  expect(isFilm([{ container: "Matroska", codec: "EAC3" }])).toBe(true);
  expect(isFilm([{ container: "matroska", codec: "flac" }])).toBe(false);
  expect(isFilm([{ container: "mp4", codec: "ac3" }])).toBe(true);
  expect(isFilm([{ container: "mp4", codec: "alac" }])).toBe(false);
  expect(isFilm([{ container: "avi", codec: "ac3" }])).toBe(false);
  expect(isFilm(undefined)).toBe(false);
});
