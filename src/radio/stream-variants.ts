import type { Station } from "./directory";
/** Remove only an explicit codec/bitrate suffix; named programmes remain distinct. */
export function streamFamilyName(name: string) {
  return name
    .trim()
    .replace(
      /\s*[[(]((?:(?:MP3|AAC\+?|FLAC|OPUS|OGG|VORBIS)|\d{2,4}\s*(?:kbit\/s|kbps|k)|[\s,/+-])+)[\])]\s*$/i,
      "",
    )
    .replace(/\s+\d{2,4}\s+(?:MP3|AAC\+?|FLAC|OPUS|OGG|VORBIS)$/i, "")
    .replace(
      /\s+(?:(?:MP3|AAC\+?|FLAC(?:\+meta)?|OPUS|OGG|VORBIS)|\d{2,4}\s*(?:kbit\/s|kbps|k))(?:[\s,/+-]+(?:(?:MP3|AAC\+?|FLAC(?:\+meta)?|OPUS|OGG|VORBIS)|\d{2,4}\s*(?:kbit\/s|kbps|k)))*$/i,
      "",
    )
    .trim();
}
function website(station: Station) {
  if (!station.website) return undefined;
  const url = new URL(station.website);
  return url.hostname.replace(/^www\./, "");
}
/** Directory entries have individual UUIDs. Only matching name, country and homepage suggest variants. */
export function stationStreams(selected: Station, candidates: readonly Station[]) {
  const name = streamFamilyName(selected.name).normalize("NFKC").toLocaleLowerCase(),
    home = website(selected),
    country = (row: Station) =>
      selected.countryCode && row.countryCode
        ? selected.countryCode === row.countryCode
        : selected.country === row.country;
  const choices = [
    selected,
    ...candidates.filter(
      (row) =>
        row.uuid !== selected.uuid &&
        !!home &&
        website(row) === home &&
        country(row) &&
        streamFamilyName(row.name).normalize("NFKC").toLocaleLowerCase() === name,
    ),
  ];
  const seen = new Set<string>();
  return choices
    .filter((row) => {
      const key =
        row.bitrate && row.codec ? `${row.codec.trim().toUpperCase()}:${row.bitrate}` : row.uuid;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.bitrate - a.bitrate);
}
