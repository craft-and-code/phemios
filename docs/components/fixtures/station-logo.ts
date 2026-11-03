/** Locally drawn fictional station artwork; never contacts a provider or native host. */
export async function stationLogoBytes(mark = "R", size = 40): Promise<ArrayBuffer> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d")!;
  context.scale(size / 40, size / 40);
  context.fillStyle = "#d8f36a";
  context.fillRect(0, 0, 40, 40);
  context.fillStyle = "#151819";
  context.font = "bold 26px sans-serif";
  context.fillText(mark, 10, 30);
  return Uint8Array.from(atob(canvas.toDataURL().split(",")[1]!), (c) => c.charCodeAt(0)).buffer;
}
