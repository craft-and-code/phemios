import properties from "./properties.json";
import { demoMusic, demoSnapshot, demoAuthor } from "./catalog";
/** Catalogue statistics derive only from the ten real demo files; unknown country/label facts stay absent. */
export function demoStatistics(server: string, offset: number) {
  const snapshot = demoSnapshot(server),
    files = Object.values(properties);
  const page = (items: unknown[]) => ({
    items: items.slice(offset, offset + 50),
    offset,
    limit: 50,
    total: items.length,
    scanned_at: 1,
  });
  function buckets(label: (row: (typeof files)[number]) => string) {
    const rows = new Map<string, { label: string; count: number; bytes: number }>();
    for (const row of files) {
      const key = label(row),
        held = rows.get(key) ?? { label: key, count: 0, bytes: 0 };
      held.count++;
      held.bytes += row.size;
      rows.set(key, held);
    }
    return page([...rows.values()]);
  }
  const rankings = snapshot.artists.map((artist) => ({
    reference: artist.reference,
    name: artist.name,
    tracks: snapshot.tracks.filter((row) => row.artist === artist.reference).length,
  }));
  const decades = [...new Set(demoMusic.map((row) => Math.floor(row.year / 10) * 10))]
    .sort()
    .map((year) => ({
      label: String(year),
      count: demoMusic.filter((row) => Math.floor(row.year / 10) * 10 === year).length,
      bytes: demoMusic
        .filter((row) => Math.floor(row.year / 10) * 10 === year)
        .reduce((sum, row) => sum + properties[row.id as keyof typeof properties].size, 0),
    }));
  return {
    scanned_at: 1,
    files: files.length,
    tracks: snapshot.tracks.length,
    albums: snapshot.albums.length,
    compilations: 0,
    artists: snapshot.artists.length,
    album_artists: snapshot.artists.length,
    labels: 0,
    genres: new Set(demoMusic.map((row) => row.genre)).size,
    duration_ms: demoMusic.reduce((sum, row) => sum + row.duration, 0),
    bytes: files.reduce((sum, row) => sum + row.size, 0),
    tracks_without_album: 0,
    completeness: { covers: 1, years: 1, genres: 1, mbid: 0 },
    by_codec: buckets((row) => row.codec),
    by_quality: buckets((row) => (row.lossless ? "lossless" : "lossy")),
    by_sample_rate: buckets((row) => String(row.sample_rate)),
    by_decade: page(decades),
    by_country: page([]),
    roles: page([
      {
        role: "composer",
        artists: new Set(demoMusic.map((row) => demoAuthor(row.author).name)).size,
        credits: demoMusic.length,
      },
    ]),
    top: { artists: page(rankings), writers: page(rankings) },
  };
}
