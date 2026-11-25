/** Built-in editions share report facts; only their visual composition changes. */
export const artistReportEditions = [
  "print",
  "editorial",
  "nocturne",
  "studio",
  "panorama",
] as const;
export type ArtistReportEdition = (typeof artistReportEditions)[number];
export type ArtistReportImage = {
  reference: string;
  kind: "portrait" | "background" | "banner" | "cover";
  bytes: Uint8Array;
  source?: string;
};
export function isArtistReportEdition(value: unknown): value is ArtistReportEdition {
  return artistReportEditions.some((edition) => edition === value);
}

/** Bounded worker payload, with room for a photo gallery and owned/missing album covers. */
export const artistReportImageLimit = 64;
export const artistReportImageBytes = 24 * 1024 * 1024;
export function appendArtistReportImage(images: ArtistReportImage[], image: ArtistReportImage) {
  if (
    images.length >= artistReportImageLimit ||
    images.reduce((n, row) => n + row.bytes.length, 0) + image.bytes.length > artistReportImageBytes
  )
    return false;
  images.push(image);
  return true;
}
export function artistReportImageNotice(report: { imageNotice?: string }, message: string) {
  report.imageNotice = [report.imageNotice, message].filter(Boolean).join("\n");
}
