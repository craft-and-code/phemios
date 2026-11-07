/** Inert text and raster-only preview admission shared by the view and live provider. */
export function previewFormat(name: string): "image" | "text" | undefined {
  if (/\.(png|jpe?g|webp|gif)$/i.test(name)) return "image";
  if (/\.(json|log|txt|md|markdown|lrc|csv|m3u8?)$/i.test(name)) return "text";
  return undefined;
}
