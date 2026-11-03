import { t } from "../i18n";
import { homeAvatarUrl } from "./settings";
/** Recode the explicit local file to a small passive raster fitting the shared account preference. */
export async function encodeHomeAvatar(file: File): Promise<string> {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    !file.size ||
    file.size > 16 * 1024 * 1024
  )
    throw new Error(t("Choisissez une photo PNG, JPEG ou WebP de moins de 16 Mio."));
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error(t("Photo invalide.")));
      image.src = url;
    });
    if (
      !image.naturalWidth ||
      !image.naturalHeight ||
      image.naturalWidth * image.naturalHeight > 32_000_000
    )
      throw new Error(t("Photo invalide."));
    const canvas = document.createElement("canvas"),
      context = canvas.getContext("2d");
    if (!context) throw new Error(t("La préparation de la photo est indisponible."));
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    for (const size of [256, 192, 128, 96, 64, 48]) {
      canvas.width = size;
      canvas.height = size;
      context.drawImage(
        image,
        (image.naturalWidth - side) / 2,
        (image.naturalHeight - side) / 2,
        side,
        side,
        0,
        0,
        size,
        size,
      );
      for (const quality of [0.85, 0.65, 0.45]) {
        const raw = canvas.toDataURL("image/webp", quality);
        if (raw.length <= 6500) return homeAvatarUrl(raw);
      }
    }
    throw new Error(t("La photo est trop volumineuse."));
  } finally {
    URL.revokeObjectURL(url);
  }
}
