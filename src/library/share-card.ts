import { t } from "../i18n";
/** Visible music metadata only; source paths, account names and playback state never enter the card. */
export interface ShareCard {
  title: string;
  artist: string;
  album: string;
  image?: string | undefined;
}
export const shareCardText = (card: ShareCard) =>
  [card.title, card.artist, card.album].filter(Boolean).join(" · ");
/** Local raster export suitable for attachment or a user-chosen image host. No upload occurs here. */
export async function renderShareCard(card: ShareCard): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const candidate = canvas.getContext("2d");
  if (!candidate) throw Error(t("Création de l’image indisponible."));
  const context = candidate;
  context.fillStyle = "#111714";
  context.fillRect(0, 0, 1200, 630);
  if (card.image) {
    const image = new Image();
    image.referrerPolicy = "no-referrer";
    image.crossOrigin = "anonymous";
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        image.src = "";
        reject(Error(t("Pochette indisponible pour le partage.")));
      }, 8000);
      image.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      image.onerror = () => {
        clearTimeout(timer);
        reject(Error(t("Pochette indisponible pour le partage.")));
      };
      image.src = card.image!;
    });
    const scale = Math.min(490 / image.width, 490 / image.height),
      w = image.width * scale,
      h = image.height * scale;
    context.drawImage(image, 40 + (490 - w) / 2, 70 + (490 - h) / 2, w, h);
  }
  function text(value: string, y: number, size: number, colour: string, maxLines: number) {
    context.fillStyle = colour;
    context.font = `${size}px system-ui`;
    let line = "",
      lines = 0;
    for (const character of value.slice(0, 512)) {
      if (context.measureText(line + character).width > 570) {
        context.fillText(line, 570, y + lines * size * 1.25);
        line = "";
        lines++;
        if (lines === maxLines) return y + lines * size * 1.25;
      }
      line += character;
    }
    context.fillText(line, 570, y + lines * size * 1.25);
    return y + (lines + 1) * size * 1.25;
  }
  text(t("EN ÉCOUTE"), 108, 20, "#a1c75d", 1);
  const titleEnd = text(card.title, 200, 48, "#f4f7f3", 3);
  const artistEnd = text(card.artist, titleEnd + 18, 32, "#dce6dc", 2);
  text(card.album, artistEnd + 14, 26, "#b8c6b9", 2);
  context.fillStyle = "#a1c75d";
  context.font = "20px system-ui";
  context.textAlign = "right";
  context.textBaseline = "bottom";
  context.fillText("Phémios", 1160, 560);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error(t("Création de l’image indisponible.")))),
      "image/png",
    ),
  );
}
