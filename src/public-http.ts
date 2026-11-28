import { publicMediaAddress } from "./platform/public-media-address";
/** Public HTTPS only, no account token/cookies/referrer, no redirect to another authority.
 * CORS remains enforced by the browser. Never use an anonymous third-party proxy.
 */
export async function publicBytes(
  address: string,
  signal?: AbortSignal,
  limit = 64 * 1024 * 1024,
): Promise<Uint8Array<ArrayBuffer>> {
  const url = publicMediaAddress(address, 8192);
  if (!url || url.protocol !== "https:" || url.port)
    throw new Error("Une adresse publique HTTPS est nécessaire dans le navigateur.");
  try {
    const combined = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(limit > 8 * 1024 * 1024 ? 60000 : 15000)])
      : AbortSignal.timeout(limit > 8 * 1024 * 1024 ? 60000 : 15000);
    combined.throwIfAborted();
    const response = await fetch(url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      signal: combined,
    });
    if (combined.aborted || !response.ok) {
      void response.body?.cancel().catch(() => {});
      combined.throwIfAborted();
      throw new Error(`Service indisponible (HTTP ${response.status}).`);
    }
    const bytes = await boundedBody(response, limit);
    combined.throwIfAborted();
    return bytes;
  } catch (failure) {
    if (signal?.aborted) throw new Error("Action annulée.");
    if (failure instanceof TypeError)
      throw new Error(
        "Ce service refuse l’accès du navigateur (CORS, redirection ou réseau). Utilisez son adresse HTTPS directe ou l’application desktop.",
      );
    throw failure;
  }
}
export async function publicText(
  address: string,
  signal?: AbortSignal,
  limit = 8 * 1024 * 1024,
): Promise<string> {
  return new TextDecoder("utf-8", { fatal: true }).decode(
    await publicBytes(address, signal, limit),
  );
}

export async function publicJson(
  address: string,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  return JSON.parse(await publicText(address, signal, 2 * 1024 * 1024)) as Record<string, unknown>;
}

/** Bound response bytes and cancel oversized streams before decoding. */
export async function boundedBody(
  response: Response,
  limit: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const declared = response.headers.get("content-length");
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > limit)) {
    await response.body?.cancel();
    throw new Error("Réponse Web trop volumineuse.");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Réponse Web vide.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const row = await reader.read();
      if (row.done) break;
      size += row.value.length;
      if (size > limit) throw new Error("Réponse Web trop volumineuse.");
      chunks.push(row.value);
    }
  } catch (error) {
    await reader.cancel();
    throw error;
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}
