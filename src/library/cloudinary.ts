import { createSignal, onCleanup } from "solid-js";
import { t } from "../i18n";
export interface CloudinarySettings {
  cloud: string;
  preset: string;
}
const key = "phemios.cloudinary.v1",
  changed = "phemios-cloudinary-changed";
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
/** Public unsigned-upload identifiers only; no API credential is accepted or stored. */
export function cloudinarySettings(raw: unknown): CloudinarySettings {
  const row = raw as CloudinarySettings;
  if (
    !row ||
    typeof row.cloud !== "string" ||
    typeof row.preset !== "string" ||
    !/^[a-zA-Z0-9_-]{1,100}$/.test(row.cloud) ||
    row.preset.length < 1 ||
    row.preset.length > 256 ||
    [...row.preset].some(
      (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  )
    throw Error(t("Cloud name ou preset Cloudinary invalide."));
  return { cloud: row.cloud, preset: row.preset };
}
export function readCloudinary(storage: Store): CloudinarySettings | undefined {
  const raw = storage.getItem(key);
  if (raw === null) return;
  if (raw.length > 4096) throw Error(t("Cloud name ou preset Cloudinary invalide."));
  return cloudinarySettings(JSON.parse(raw));
}
/** Device-local configuration has no dependency on an Aède account or session. */
export function createCloudinaryPreferences(storage: Store = localStorage) {
  const [value, setValue] = createSignal<CloudinarySettings>(),
    [error, setError] = createSignal("");
  function reload() {
    try {
      setValue(readCloudinary(storage));
      setError("");
    } catch (failure) {
      setValue(undefined);
      setError(String(failure));
    }
  }
  reload();
  window.addEventListener(changed, reload);
  onCleanup(() => window.removeEventListener(changed, reload));
  return {
    value,
    error,
    save(next: CloudinarySettings | undefined) {
      try {
        if (next) storage.setItem(key, JSON.stringify(cloudinarySettings(next)));
        else storage.removeItem(key);
        reload();
        window.dispatchEvent(new Event(changed));
      } catch (failure) {
        setError(String(failure));
      }
    },
  };
}
/** Explicit bounded PNG upload to the configured cloud, independent of playback and catalogue work. */
export async function uploadShareCard(
  blob: Blob,
  input: CloudinarySettings,
  signal: AbortSignal,
  send: typeof fetch = fetch,
): Promise<string> {
  const settings = cloudinarySettings(input);
  if (blob.type !== "image/png" || blob.size === 0 || blob.size > 4 * 1024 * 1024)
    throw Error(t("Image de partage invalide ou trop volumineuse."));
  const data = new FormData();
  data.append("file", blob, "phemios-en-ecoute.png");
  data.append("upload_preset", settings.preset);
  const response = await send(`https://api.cloudinary.com/v1_1/${settings.cloud}/image/upload`, {
    method: "POST",
    body: data,
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!response.ok)
    throw Error(t("Cloudinary a refusé l’image. Vérifiez le Cloud name et le preset non signé."));
  if (Number(response.headers.get("content-length")) > 65536)
    throw Error(t("Réponse Cloudinary invalide."));
  const reader = response.body?.getReader();
  if (!reader) throw Error(t("Réponse Cloudinary invalide."));
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "",
    size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 65536) {
        await reader.cancel();
        throw Error(t("Réponse Cloudinary invalide."));
      }
      text += decoder.decode(part.value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  const value = JSON.parse(text) as { secure_url?: unknown };
  if (typeof value.secure_url !== "string" || value.secure_url.length > 4096)
    throw Error(t("Réponse Cloudinary invalide."));
  const url = new URL(value.secure_url);
  if (
    url.protocol !== "https:" ||
    url.hostname !== "res.cloudinary.com" ||
    url.username ||
    url.password ||
    url.port ||
    !url.pathname.startsWith(`/${settings.cloud}/image/upload/`)
  )
    throw Error(t("Réponse Cloudinary invalide."));
  return url.href;
}
