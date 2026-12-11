import { t } from "../i18n";

export interface TagPicture {
  id: string;
  role: number;
  format: string;
  bytes: number;
  reference: string;
  count: number;
}

const maxImageBytes = 8 * 1024 * 1024;
const formats = new Set(["jpeg", "png", "gif", "webp", "bmp", "tiff"]);
const roles = [
  "Autre image",
  "Icône du fichier",
  "Autre icône",
  "Recto de la pochette",
  "Verso de la pochette",
  "Page du livret",
  "Disque ou étiquette",
  "Artiste principal",
  "Photo de l’artiste",
  "Chef d’orchestre",
  "Groupe ou orchestre",
  "Photo du compositeur",
  "Auteur des paroles",
  "Lieu d’enregistrement",
  "Pendant l’enregistrement",
  "Pendant la représentation",
  "Capture vidéo",
  "Poisson coloré",
  "Illustration",
  "Logo de l’artiste",
  "Logo de l’éditeur",
] as const;

export const tagPictureRole = (role: number) => t(roles[role] ?? "Autre image");

function invalid() {
  return Error(t("Réponse des images intégrées invalide."));
}

export function parseTagPictures(raw: unknown, references: readonly string[]) {
  const reply = raw as { items?: unknown; partial?: unknown } | null;
  if (
    !Array.isArray(reply?.items) ||
    reply.items.length > 256 ||
    typeof reply.partial !== "boolean"
  )
    throw invalid();
  const admitted = new Set(references);
  const seen = new Set<string>();
  const items = (reply.items as TagPicture[]).map((picture) => {
    if (
      !picture ||
      typeof picture.id !== "string" ||
      !/^[a-f0-9]{64}$/.test(picture.id) ||
      !Number.isInteger(picture.role) ||
      picture.role < 0 ||
      picture.role > 255 ||
      !formats.has(picture.format) ||
      !Number.isSafeInteger(picture.bytes) ||
      picture.bytes <= 0 ||
      picture.bytes > maxImageBytes ||
      !admitted.has(picture.reference) ||
      !Number.isSafeInteger(picture.count) ||
      picture.count <= 0 ||
      picture.count > admitted.size
    )
      throw invalid();
    const key = `${picture.role}:${picture.id}`;
    if (seen.has(key)) throw invalid();
    seen.add(key);
    return picture;
  });
  return { items, partial: reply.partial };
}

export function decodeTagPicture(raw: unknown, picture: TagPicture) {
  const item = raw as { id?: unknown; role?: unknown; format?: unknown; encoded?: unknown } | null;
  if (
    item?.id !== picture.id ||
    item.role !== picture.role ||
    item.format !== picture.format ||
    typeof item.encoded !== "string" ||
    item.encoded.length !== picture.bytes * 2 ||
    !/^[a-f0-9]+$/.test(item.encoded)
  )
    throw invalid();
  const data = new Uint8Array(picture.bytes);
  const nibble = (code: number) => (code < 58 ? code - 48 : code - 87);
  for (let i = 0; i < data.length; i++) {
    data[i] =
      (nibble(item.encoded.charCodeAt(2 * i)) << 4) | nibble(item.encoded.charCodeAt(2 * i + 1));
  }
  return new Blob([data], { type: `image/${picture.format}` });
}
