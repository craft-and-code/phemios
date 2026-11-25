import type { ArtistReportImage } from "./artist-report-editions";
/** Small adapter for the pinned PDFKit 0.21 embedded variable-font and decoded-image objects. */
export function reportCanvas(
  doc: PDFKit.PDFDocument,
  structure: PDFKit.PDFStructureElement,
  font: Uint8Array,
  images: readonly ArtistReportImage[],
  displayFont: Uint8Array,
  edition: import("./artist-report-themes").MagazineEdition,
) {
  type Face = {
    postscriptName?: string;
    hasGlyphForCodePoint: (value: number) => boolean;
    variationAxes?: Record<string, unknown>;
    getVariation: (axes: Record<string, number>) => Face;
  };
  function register(bytes: Uint8Array, name: string, axes: Record<string, number>) {
    doc.font(bytes);
    let face = (doc as unknown as { _font: { font: Face } })._font.font;
    const admitted = Object.fromEntries(
      Object.entries(axes).filter(([axis]) => face.variationAxes?.[axis]),
    );
    if (Object.keys(admitted).length) face = face.getVariation(admitted);
    // PDFKit deduplicates variable instances by PostScript name, so every role gets a distinct name.
    Object.defineProperty(face, "postscriptName", {
      value: `${face.postscriptName ?? "Font"}-${name}`,
      configurable: true,
    });
    doc.registerFont(name, face as unknown as string);
  }
  register(font, "ReportBrand", { wght: 750 });
  register(font, "ReportFallback", { wght: 400 });
  register(edition === "nocturne" ? font : displayFont, "ReportBody", { wght: 400, opsz: 12 });
  register(displayFont, "ReportDisplay", { wght: edition === "panorama" ? 500 : 700, opsz: 72 });
  const unusedPhotos: ArtistReportImage[] = [];
  const photos = images.filter((image) => image.kind !== "cover");
  const gallery = photos.filter((image) => !!image.source);
  // Prefer the retrieved gallery to old cached/resized derivatives of the same photograph.
  for (const image of gallery.length ? gallery : photos) {
    if (
      !unusedPhotos.some(
        (other) =>
          other.bytes.length === image.bytes.length &&
          other.bytes.every((byte, i) => byte === image.bytes[i]),
      )
    )
      unusedPhotos.push(image);
  }
  function nextPhoto(preferred?: ArtistReportImage["kind"]) {
    const local = unusedPhotos.findIndex((image) => image.kind === preferred && !image.source);
    const matching = unusedPhotos.findIndex((image) => image.kind === preferred);
    const publicPhoto = unusedPhotos.findIndex((image) => !!image.source);
    const index =
      local >= 0 ? local : matching >= 0 ? matching : publicPhoto >= 0 ? publicPhoto : 0;
    return unusedPhotos.splice(index, 1)[0];
  }
  const photoCache = new Map<ArtistReportImage, { width: number; height: number }>();
  function box(x: number, y: number, w: number, h: number, colour: string, opacity = 1) {
    doc.save().fillOpacity(opacity).rect(x, y, w, h).fill(colour).restore();
  }
  function fontFor(value: string, display = false) {
    const preferred =
      value === "PHÉMIOS" ? "ReportBrand" : display ? "ReportDisplay" : "ReportBody";
    doc.font(preferred);
    const face = (doc as unknown as { _font: { font: Face } })._font.font;
    return Array.from(value).some(
      (char) => !/[\s\p{Cc}]/u.test(char) && !face.hasGlyphForCodePoint(char.codePointAt(0)!),
    )
      ? "ReportFallback"
      : preferred;
  }
  function text(
    value: string,
    x: number,
    y: number,
    width: number,
    size: number,
    colour: string,
    display = false,
    type = "P",
    family?: string,
  ) {
    doc
      .font(family ?? (size <= 9 && !display ? "ReportFallback" : fontFor(value, display)))
      .fontSize(size)
      .fillColor(colour)
      .text(
        value,
        x,
        y,
        type === "Artifact"
          ? { width, height: 12, lineBreak: false, ellipsis: true }
          : { width, lineGap: 2, structParent: structure, structType: type },
      );
  }
  function fitted(
    value: string,
    x: number,
    y: number,
    width: number,
    maxHeight: number,
    size: number,
    colour: string,
    type = "H1",
  ) {
    doc.font(fontFor(value, true));
    const words = value.split(/\s+/u);
    while (size > 8) {
      doc.fontSize(size);
      if (
        doc.heightOfString(value, { width, lineGap: 0 }) <= maxHeight &&
        words.every((word) => doc.widthOfString(word) <= width)
      )
        break;
      size--;
    }
    doc
      .fontSize(size)
      .fillColor(colour)
      .text(value, x, y, { width, lineGap: 0, structParent: structure, structType: type });
  }
  function photo(
    image: ArtistReportImage | undefined,
    x: number,
    y: number,
    w: number,
    h: number,
    circular = false,
  ) {
    if (!image) return false;
    let decoded = photoCache.get(image);
    if (!decoded) {
      try {
        decoded = (
          doc as unknown as { openImage: (bytes: Uint8Array) => { width: number; height: number } }
        ).openImage(image.bytes);
        if (
          !decoded ||
          decoded.width <= 0 ||
          decoded.height <= 0 ||
          decoded.width * decoded.height > 24_000_000
        )
          return false;
        photoCache.set(image, decoded);
      } catch {
        return false;
      }
    }
    doc.save().rect(x, y, w, h).clip();
    doc.markContent("Artifact", { type: "Layout" });
    // A complete image is centered in its frame; no guessed left/right subject offset.
    // Circular layouts use an inscribed rectangle, keeping even corner subjects visible.
    const scale = circular ? Math.min(w, h) / Math.hypot(decoded.width, decoded.height) : 1;
    const width = circular ? decoded.width * scale : w;
    const height = circular ? decoded.height * scale : h;
    doc.image(decoded as unknown as string, x + (w - width) / 2, y + (h - height) / 2, {
      fit: [width, height],
      align: "center",
      valign: "center",
    });
    doc.endMarkedContent();
    doc.restore();
    return true;
  }
  return { doc, box, text, fitted, photo, images, fontFor, nextPhoto };
}
export type ReportCanvas = ReturnType<typeof reportCanvas>;
