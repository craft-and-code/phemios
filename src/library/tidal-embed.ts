/** Only provider album IDs can enter the Streaming route or the official frame URL. */
export const isTidalAlbumId = (value: string) => /^[1-9][0-9]{0,19}$/.test(value);

export function tidalAlbumRoute(id: string) {
  return isTidalAlbumId(id) ? `#/streaming?album=${id}` : undefined;
}

export function tidalAlbumEmbed(id: string) {
  return isTidalAlbumId(id) ? `https://embed.tidal.com/albums/${id}` : undefined;
}
