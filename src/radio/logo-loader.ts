/** Public station logos share a four-request queue and a bounded 64-entry byte cache. */
export function createRadioLogoLoader(read: (uuid: string) => Promise<ArrayBuffer>) {
  const cache = new Map<string, Promise<ArrayBuffer>>();
  const jobs: (() => void)[] = [];
  let running = 0;
  function pump() {
    while (running < 4 && jobs.length) {
      running++;
      jobs.shift()!();
    }
  }
  return (uuid: string) => {
    const retained = cache.get(uuid);
    if (retained) return retained;
    if (jobs.length >= 64) return Promise.reject(Error("Radio logo queue is full"));
    const pending = new Promise<ArrayBuffer>((resolve, reject) => {
      jobs.push(() => {
        void Promise.resolve()
          .then(() => read(uuid))
          .then((bytes) => {
            if (bytes.byteLength > 256 * 1024) throw Error("Oversized station logo");
            if (!radioLogoType(bytes)) throw Error("Unreadable station logo");
            resolve(bytes);
          })
          .catch(reject)
          .finally(() => {
            running--;
            pump();
          });
      });
      pump();
    });
    cache.set(uuid, pending);
    if (cache.size > 64) cache.delete(cache.keys().next().value!);
    void pending.catch(() => {
      if (cache.get(uuid) === pending) cache.delete(uuid);
    });
    return pending;
  };
}
/** Only passive raster formats enter a blob image; HTML/SVG are not interpreted. */
export function radioLogoType(buffer: ArrayBuffer): string | undefined {
  const b = new Uint8Array(buffer),
    text = (start: number, end: number) => String.fromCharCode(...b.slice(start, end));
  if (b.length < 8) return;
  if (
    b[0] === 137 &&
    text(1, 4) === "PNG" &&
    b[4] === 13 &&
    b[5] === 10 &&
    b[6] === 26 &&
    b[7] === 10
  )
    return "image/png";
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "image/jpeg";
  if (["GIF87a", "GIF89a"].includes(text(0, 6))) return "image/gif";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return "image/x-icon";
}
