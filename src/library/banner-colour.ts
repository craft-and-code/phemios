/** Sample the largest opaque colour family in a loaded, local banner. */
export function bannerColour(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 24;
  try {
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const buckets = new Map<number, { count: number; channels: [number, number, number] }>();
    for (let offset = 0; offset < pixels.length; offset += 4) {
      if (pixels[offset + 3]! < 160) continue;
      const rgb = [pixels[offset]!, pixels[offset + 1]!, pixels[offset + 2]!] as const;
      const key = (rgb[0] >> 5) * 64 + (rgb[1] >> 5) * 8 + (rgb[2] >> 5);
      const bucket = buckets.get(key) ?? { count: 0, channels: [0, 0, 0] };
      bucket.count++;
      for (const channel of [0, 1, 2] as const) bucket.channels[channel] += rgb[channel];
      buckets.set(key, bucket);
    }
    const winner = [...buckets.values()].sort((a, b) => b.count - a.count)[0];
    if (!winner) return;
    const rgb = winner.channels.map((sum) => Math.round(sum / winner.count));
    const luminance = rgb.map((channel) => {
      const linear = channel / 255;
      return linear <= 0.04045 ? linear / 12.92 : ((linear + 0.055) / 1.055) ** 2.4;
    });
    const brightness = luminance[0]! * 0.2126 + luminance[1]! * 0.7152 + luminance[2]! * 0.0722;
    return {
      background: `rgb(${rgb.join(" ")})`,
      foreground: brightness > 0.179 ? "#000" : "#fff",
    };
  } catch {
    // A broken or non-readable image keeps the theme's own surface.
    return undefined;
  }
}
