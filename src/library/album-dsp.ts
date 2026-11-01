import { t } from "../i18n";
import type { AccountSession } from "./server";
import type { AnnotationPatch } from "./annotation-writes";
export interface AlbumDspContext {
  reference: string;
  owner: AccountSession | undefined;
  document: string | null;
  revision: string | null;
}
interface Reply {
  version: number;
  profile: unknown;
  album_document: unknown;
}
/** Capture the album and login across every native boundary; Aède owns all profile conversion. */
export function albumDspHost(options: {
  context: () => AlbumDspContext;
  current: (held: AlbumDspContext) => boolean;
  native: (text: string | null, request: string) => Promise<string>;
  write: (held: AlbumDspContext, patch: AnnotationPatch) => Promise<unknown>;
}) {
  const requireCurrent = (held: AlbumDspContext) => {
    if (!options.current(held)) throw Error(t("Le contexte de l’album a changé."));
  };
  async function convert(held: AlbumDspContext, text: string | null, load: boolean) {
    requireCurrent(held);
    const raw = await options.native(
      text,
      JSON.stringify({
        action: load ? "album_load" : "album_extract",
        sample_rate: 48000,
        ...(load ? { document: held.document } : {}),
      }),
    );
    requireCurrent(held);
    const reply = JSON.parse(raw) as Reply;
    if (
      reply.version !== 1 ||
      !reply.profile ||
      typeof reply.profile !== "object" ||
      Array.isArray(reply.profile) ||
      typeof reply.album_document !== "string"
    )
      throw Error(t("Profil DSP d’album Aède invalide."));
    return reply;
  }
  return {
    async read() {
      const held = options.context();
      return JSON.stringify((await convert(held, null, true)).profile);
    },
    async save(text: string) {
      const held = options.context();
      const reply = await convert(held, text, false);
      requireCurrent(held);
      await options.write(held, {
        album_dsp: reply.album_document as string,
        expected_album_dsp: held.revision,
      });
    },
    async clear() {
      const held = options.context();
      requireCurrent(held);
      await options.write(held, { album_dsp: null, expected_album_dsp: held.revision });
    },
  };
}
