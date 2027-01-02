import {
  parseSpectrogramSettings,
  defaultSpectrogramSettings,
  type SpectrogramSettings,
} from "./spectrogram-settings";
import { validAnalysisSections, type AnalysisSection } from "../analysis-report/disclosure";
import { interfacePreferences } from "./account-preferences";
import { announceSetting } from "./saved-settings";
import { getOwner, onCleanup } from "solid-js";
import { batch, createSignal } from "solid-js";
import { t } from "../i18n";
import { artistAlbumOrders, type ArtistAlbumOrder } from "./artist-presentation";
import {
  coverSections,
  createCoverSizing,
  defaultCoverSizes,
  type CoverSizes,
} from "./cover-sizing";
export const pageSizes = [25, 50, 100, 200] as const;
export const artistSlideshowSeconds = [1, 2, 3.5, 5, 8, 10, 15, 30] as const;
export type ArtistView = "discography" | "editorial";
export interface ToolPreferences extends CoverSizes {
  spectrogram?: SpectrogramSettings;
  analysisSections: AnalysisSection[];
  artistView: ArtistView;
  artistPublicationView: "filters" | "sections";
  artistEditionView: "grouped" | "separate";
  artistAlbumOrder: ArtistAlbumOrder;
  personalResultsView: "mixed" | "sections";
  artistSlideshowSeconds: number;
  full: boolean;
  threads: number;
  summaries: boolean;
  discography: boolean;
  credits: boolean;
  portraits: boolean;
  identify: boolean;
  contributeFingerprints: boolean;
  covers: boolean;
  fanart: boolean;
  lyrics: boolean;
  discogs: boolean;
  excluded: ("local" | "server")[];
  trackPageSize: number;
  showMissingAlbums: boolean;
  albumAlphabetThreshold: number;
  artistAlphabetThreshold: number;
}
export const defaultToolPreferences: ToolPreferences = {
  spectrogram: defaultSpectrogramSettings,
  analysisSections: [],
  artistView: "discography",
  artistPublicationView: "filters",
  artistEditionView: "grouped",
  artistAlbumOrder: "automatic",
  personalResultsView: "mixed",
  artistSlideshowSeconds: 3.5,
  full: false,
  threads: 0,
  summaries: true,
  discography: false,
  credits: false,
  portraits: false,
  identify: false,
  contributeFingerprints: false,
  covers: true,
  fanart: false,
  lyrics: false,
  discogs: false,
  excluded: [],
  trackPageSize: 50,
  showMissingAlbums: true,
  ...defaultCoverSizes,
  albumAlphabetThreshold: 1000,
  artistAlphabetThreshold: 200,
};
/** Cover rails use bounded pixel steps; each supported view can override the default. */
function validCoverSize(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 100 &&
    value <= 280 &&
    value % 10 === 0
  );
}
function validCoverOverrides(value: unknown): boolean {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.entries(value).every(
      ([key, size]) => coverSections.some((section) => section === key) && validCoverSize(size),
    )
  );
}
const key = "phemios.tools.v1";
type Store = Pick<Storage, "getItem" | "setItem">;
function validate(raw: unknown): ToolPreferences {
  const row = raw as ToolPreferences;
  const artistView = (raw as Record<string, unknown> | null)?.artistView;
  if (
    !row ||
    typeof row !== "object" ||
    Array.isArray(row) ||
    ![
      row.showMissingAlbums === undefined ? true : row.showMissingAlbums,
      row.coverSizesLinked === undefined ? true : row.coverSizesLinked,
      row.full,
      row.summaries,
      row.discography === undefined ? false : row.discography,
      row.credits === undefined ? false : row.credits,
      row.portraits ?? false,
      row.identify ?? false,
      row.contributeFingerprints ?? false,
      row.covers,
      row.fanart,
      row.lyrics,
      row.discogs === undefined ? false : row.discogs,
    ].every((v) => typeof v === "boolean") ||
    !(
      artistView === undefined ||
      artistView === "portrait" ||
      artistView === "discography" ||
      artistView === "editorial"
    ) ||
    (row.artistPublicationView !== undefined &&
      !["filters", "sections"].includes(row.artistPublicationView)) ||
    (row.artistEditionView !== undefined &&
      !["grouped", "separate"].includes(row.artistEditionView)) ||
    (row.artistAlbumOrder !== undefined && !artistAlbumOrders.includes(row.artistAlbumOrder)) ||
    (row.personalResultsView !== undefined &&
      !["mixed", "sections"].includes(row.personalResultsView)) ||
    (row.artistSlideshowSeconds !== undefined &&
      !artistSlideshowSeconds.some((seconds) => seconds === row.artistSlideshowSeconds)) ||
    !validAnalysisSections(row.analysisSections === undefined ? [] : row.analysisSections) ||
    (row.albumAlphabetThreshold !== undefined &&
      (!Number.isInteger(row.albumAlphabetThreshold) ||
        row.albumAlphabetThreshold < 0 ||
        row.albumAlphabetThreshold > 1000000)) ||
    (row.artistAlphabetThreshold !== undefined &&
      (!Number.isInteger(row.artistAlphabetThreshold) ||
        row.artistAlphabetThreshold < 0 ||
        row.artistAlphabetThreshold > 1000000)) ||
    !validCoverSize(row.coverSize === undefined ? 150 : row.coverSize) ||
    !validCoverOverrides(row.coverSizes === undefined ? {} : row.coverSizes) ||
    !Number.isInteger(row.threads) ||
    row.threads < 0 ||
    row.threads > 64 ||
    !pageSizes.some((size) => size === row.trackPageSize) ||
    !Array.isArray(row.excluded) ||
    row.excluded.some((source) => source !== "local" && source !== "server") ||
    Object.keys(row).some((field) => !Object.hasOwn(defaultToolPreferences, field))
  )
    throw new Error(t("Options enregistrées illisibles."));
  return {
    ...row,
    spectrogram: parseSpectrogramSettings(row.spectrogram ?? defaultSpectrogramSettings),
    analysisSections: row.analysisSections === undefined ? [] : row.analysisSections,
    artistView: artistView === "editorial" ? "editorial" : "discography",
    artistPublicationView: row.artistPublicationView ?? "filters",
    artistEditionView: row.artistEditionView ?? "grouped",
    artistAlbumOrder: row.artistAlbumOrder ?? defaultToolPreferences.artistAlbumOrder,
    personalResultsView: row.personalResultsView ?? "mixed",
    artistSlideshowSeconds:
      row.artistSlideshowSeconds ?? defaultToolPreferences.artistSlideshowSeconds,
    coverSize: row.coverSize === undefined ? 150 : row.coverSize,
    coverSizesLinked: row.coverSizesLinked ?? defaultToolPreferences.coverSizesLinked,
    albumAlphabetThreshold: row.albumAlphabetThreshold ?? 1000,
    artistAlphabetThreshold: row.artistAlphabetThreshold ?? 200,
    coverSizes: row.coverSizes === undefined ? {} : row.coverSizes,
    discogs: row.discogs === undefined ? false : row.discogs,
    discography: row.discography === undefined ? false : row.discography,
    credits: row.credits ?? false,
    portraits: row.portraits ?? false,
    identify: row.identify ?? false,
    contributeFingerprints: row.contributeFingerprints ?? false,
    showMissingAlbums: row.showMissingAlbums === undefined ? true : row.showMissingAlbums,
  };
}
/** Read non-secret scan, enrichment and browsing choices; preserve invalid stores. */
export function readToolPreferences(storage: Store): ToolPreferences {
  const raw = storage.getItem(key);
  if (raw === null) return { ...defaultToolPreferences, excluded: [] };
  if (raw.length > 4096) throw new Error(t("Options enregistrées illisibles."));
  return validate(JSON.parse(raw));
}
/** Merge independent sections before writing; a failed write never claims a saved choice. */
export function saveToolPreferences(
  storage: Store,
  patch: Partial<ToolPreferences>,
): ToolPreferences {
  const next = validate({ ...readToolPreferences(storage), ...patch });
  storage.setItem(key, JSON.stringify(next));
  announceSetting(key, JSON.stringify(next));
  if (typeof window !== "undefined") window.dispatchEvent(new Event("phemios-tools-saved"));
  return next;
}
/** Reactive settings update only after persistence; callers display the returned error. */
export function createToolPreferences(storage: Store = interfacePreferences) {
  const [value, setValue] = createSignal({
    ...defaultToolPreferences,
    excluded: [] as ToolPreferences["excluded"],
  });
  const [error, setError] = createSignal("");
  try {
    setValue(readToolPreferences(storage));
  } catch (failure) {
    setError(String(failure));
  }
  if (typeof window !== "undefined" && getOwner()) {
    const reload = () => {
      try {
        setValue(readToolPreferences(storage));
        setError("");
      } catch (failure) {
        setError(String(failure));
      }
    };
    const reloadProfile = () =>
      batch(() => {
        sizing.clearCoverSizePreview();
        reload();
      });
    window.addEventListener("phemios-tools-saved", reload);
    window.addEventListener("phemios-settings-loaded", reloadProfile);
    onCleanup(() => {
      window.removeEventListener("phemios-tools-saved", reload);
      window.removeEventListener("phemios-settings-loaded", reloadProfile);
    });
  }
  const update = (patch: Partial<ToolPreferences>) => {
    try {
      setValue(saveToolPreferences(storage, patch));
      setError("");
    } catch (failure) {
      setError(String(failure));
    }
  };
  const sizing = createCoverSizing(value, update);
  return { value, error, update, ...sizing };
}
