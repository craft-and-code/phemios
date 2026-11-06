/** Retain publisher artwork except for small, recognized Apple CDN thumbnails. */
export function podcastArtworkUrl(image: string): string {
  try {
    const url = new URL(image);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !url.hostname.endsWith(".mzstatic.com")
    )
      return image;
    const match = /\/(\d{1,4})x(\d{1,4})(bb(?:-\d{1,3})?\.(?:jpe?g|png|webp))$/i.exec(url.pathname);
    if (
      !match ||
      Number(match[1]) !== Number(match[2]) ||
      Number(match[1]) < 1 ||
      Number(match[1]) >= 600
    )
      return image;
    url.pathname = url.pathname.replace(/[^/]+$/, `600x600${match[3]}`);
    return url.href;
  } catch {
    return image;
  }
}
