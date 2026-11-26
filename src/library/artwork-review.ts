import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js";
import { t } from "../i18n";
import { discogsLogoMessage, logoResultMessage, type LogoOrigin } from "./artwork-logo-result";
export type ArtworkFamily = "logo" | "portrait" | "banner" | "background";
export type ArtworkCandidate = {
  reference: string;
  name: string;
  family: ArtworkFamily;
  token: string;
  url: string;
  origin: LogoOrigin;
};
/** Only an explicit confirmation publishes the engine's account-bound, expiring candidate. */
export function createArtworkReview<Scope extends object>(
  scope: () => Scope | false,
  request: (scope: Scope, body: Record<string, unknown>) => Promise<unknown>,
  saved: (scope: Scope) => Promise<unknown>,
) {
  const owner = createMemo(scope);
  const [candidate, setCandidate] = createSignal<ArtworkCandidate>();
  const [active, setActive] = createSignal<string>();
  const [error, setError] = createSignal("");
  const [message, setMessage] = createSignal("");
  const [discogs, setDiscogs] = createSignal<{ reference: string; url: string }>();
  let alive = true,
    ticket = 0,
    timer: ReturnType<typeof setTimeout> | undefined;
  function clear() {
    clearTimeout(timer);
    const held = candidate();
    if (held) URL.revokeObjectURL(held.url);
    setCandidate(undefined);
  }
  createEffect(
    on(owner, () => {
      ticket++;
      clear();
      setActive(undefined);
      setError("");
      setMessage("");
      setDiscogs(undefined);
    }),
  );
  onCleanup(() => {
    alive = false;
    ticket++;
    clear();
  });
  async function search(row: { reference: string; name: string }, family: ArtworkFamily) {
    const held = owner();
    if (!held || active() || candidate()) return;
    const sequence = ++ticket,
      current = () => alive && owner() === held && ticket === sequence;
    setActive(row.reference);
    setError("");
    setMessage("");
    setDiscogs(undefined);
    try {
      const result = (await request(held, {
        reference: row.reference,
        kind: family,
        preview: true,
        ...(row.reference.startsWith("label:")
          ? { discogs_fallback: true, discogs_image: true }
          : {}),
      })) as {
        candidate?: unknown;
        preview?: { bytes?: unknown; mime?: unknown; ttl_seconds?: unknown };
        origin?: LogoOrigin;
        discogs_url?: string;
        discogs_status?: string;
      } | null;
      if (!current()) return;
      if (result === null) {
        setMessage(t("Aucune image trouvée pour {0}.", row.name));
        return;
      }
      if (
        typeof result.discogs_url === "string" &&
        /^https:\/\/www\.discogs\.com\/label\/[1-9]\d*$/.test(result.discogs_url)
      ) {
        setDiscogs({ reference: row.reference, url: result.discogs_url });
        setMessage(discogsLogoMessage(result.discogs_status, true));
        return;
      }
      const image = result.preview;
      if (
        typeof result.candidate !== "string" ||
        !/^[a-f0-9]{64}$/.test(result.candidate) ||
        !image ||
        !["image/png", "image/jpeg"].includes(image.mime as string) ||
        !Number.isSafeInteger(image.ttl_seconds) ||
        (image.ttl_seconds as number) < 1 ||
        (image.ttl_seconds as number) > 600 ||
        !Array.isArray(image.bytes) ||
        image.bytes.length < 1 ||
        image.bytes.length > 192 * 1024 ||
        image.bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 255) ||
        !result.origin
      )
        throw Error(t("Aperçu d’image Aède invalide."));
      logoResultMessage(result.origin, row.name);
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(image.bytes)], { type: image.mime as string }),
      );
      setCandidate({ ...row, family, token: result.candidate, url, origin: result.origin });
      timer = setTimeout(
        () => {
          if (alive && owner() === held && candidate()?.token === result.candidate) {
            clear();
            setError("");
            setMessage(t("Cet aperçu a expiré. Relancez la recherche."));
          }
        },
        (image.ttl_seconds as number) * 1000,
      );
    } catch (failure) {
      if (current()) setError(String(failure));
    } finally {
      if (current()) setActive(undefined);
    }
  }
  async function review(accept: boolean) {
    const held = owner(),
      image = candidate();
    if (!held || !image || active()) return;
    const sequence = ++ticket,
      current = () => alive && owner() === held && ticket === sequence;
    let committed = false;
    setActive(image.reference);
    setError("");
    setMessage("");
    try {
      const result = await request(held, {
        reference: image.reference,
        kind: image.family,
        candidate: image.token,
        accept,
      });
      if (!current()) return;
      if (accept) {
        if (!result || typeof result !== "object")
          throw Error(t("Réponse d’Aède invalide pour ce logo."));
        logoResultMessage(result as LogoOrigin, image.name);
      } else if (result !== null) throw Error(t("Réponse d’Aède invalide pour ce logo."));
      committed = true;
      clear();
      setMessage(t(accept ? "Image enregistrée pour {0}." : "Image écartée pour {0}.", image.name));
      if (accept) await saved(held);
    } catch (failure) {
      if (current())
        setError(
          committed
            ? t("Image enregistrée. Actualisez la liste pour vérifier son état.")
            : String(failure),
        );
    } finally {
      if (current()) setActive(undefined);
    }
  }
  return { candidate, active, error, message, discogs, search, review };
}
