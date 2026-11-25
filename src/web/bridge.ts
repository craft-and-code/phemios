import { demoMusic, demoAuthor } from "./catalog";
import { boundedBody } from "./http";
import { parsePersonalBackup } from "../library/application-backup";
import { publicBytes } from "./public-http";
import { webRadio } from "./radio";
import { resolveWebPodcast, webPodcastFeed } from "./podcasts";
import { webWikipedia, cachedWebBiography } from "./wikipedia";
import {
  mutateWebPrivateData,
  webPrivateKey,
  webPrivateTransaction,
  emptyWebPrivateData,
} from "./private-data";
import { webDownload, webImportJson } from "./files";
import { publicMediaAddress } from "../platform/public-media-address";
import { demoAccount, demoMedia, demoSnapshot } from "./catalog";
import { demoRequest } from "./demo-api";
import { WebPlayer } from "./player";
import { WebSession } from "./session";
import { assertPersonalWeb, webMode } from "./runtime";
const modeKey = "phemios.web.mode.v1";
export async function changeWebMode(mode: "demo" | "personal", reset = false) {
  if (mode === "personal") assertPersonalWeb();
  player.stop();
  if (reset)
    await webPrivateTransaction(webPrivateKey(demoOwner), publicLife.signal, () =>
      emptyWebPrivateData(),
    );
  await session.logout();
  if (reset)
    localStorage.removeItem(
      "phemios.interface-profile.v1:" +
        encodeURIComponent(JSON.stringify(["server", `${location.origin}/web-demo`, "web-demo"])),
    );
  localStorage.setItem(modeKey, mode);
  location.reload();
}
const player = new WebPlayer(async (reference, signal) =>
  webMode() === "demo" ? { url: demoMedia(reference) } : session.media(reference, signal),
);
let publicLife = new AbortController();
const session = new WebSession(location.origin, () => {
  player.stop();
  publicLife.abort();
  publicLife = new AbortController();
  window.dispatchEvent(new Event("phemios-web-session-retired"));
});
const demoOwner = {
  // Zero is reserved for the synthetic profile; named login generations start at one.
  nativeSession: "0",
  server: `${location.origin}/web-demo`,
  account: demoAccount,
};
const absentLocal = {
  enabled: false,
  running: false,
  roots: [],
  keys: { fanart: false, acoustid: false },
};
/** Narrow browser implementation of the existing typed bridge. Unsupported native operations stay explicit. */
export async function webCall<T>(command: string, args: Record<string, unknown>): Promise<T> {
  const demo = webMode() === "demo",
    owner = demo ? demoOwner : session.current();
  if (
    [args.expectedSession, args.session].some(
      (ticket) => ticket !== undefined && ticket !== owner?.nativeSession,
    )
  )
    throw new Error("Session remplacée ou déconnectée.");
  const signal = publicLife.signal;
  let result: unknown;
  if (command === "aede_session") result = args.source === "local" ? null : (owner ?? null);
  else if (command === "aede_cache") result = null;
  else if (command === "local_status") result = absentLocal;
  else if (command === "aede_sync")
    result = demo ? demoSnapshot(demoOwner.server) : await session.snapshot();
  else if (command === "aede_login") {
    assertPersonalWeb();
    result = await session.login(String(args.server), String(args.username), String(args.password));
  } else if (command === "aede_logout") {
    player.stop();
    await session.logout();
  } else if (command === "aede_request") {
    const path = String(args.path),
      query = (args.query ?? {}) as Record<string, string>,
      method = String(args.method ?? "GET");
    result = demo
      ? demoRequest(path, query, method, args.body, demoOwner.server)
      : await session.request(path, query, method, args.body ?? null);
  } else if (command === "aede_artwork")
    result = await session.request(
      "/api/v1/artwork",
      { ref: String(args.reference), kind: String(args.kind), size: "512" },
      "GET",
      null,
      true,
    );
  else if (command === "playback_devices")
    result = [
      { id: "@browser", name: "Sortie audio du navigateur · DSP Aède WebAssembly", default: true },
    ];
  else if (command === "playback_state") result = player.snapshot();
  else if (command === "playback_start")
    result = await player.start(
      args.tracks as string[],
      Number(args.index),
      String(args.device ?? ""),
      String(args.policy),
      args.fadeIn === true,
    );
  else if (command === "playback_append")
    result = player.append(
      Number(args.queueId),
      Number(args.expectedTotal),
      args.tracks as string[],
    );
  else if (command === "playback_control")
    result = await player.control(String(args.action), args.value);
  else if (command.startsWith("radio_")) result = await webRadio(command, args, signal);
  else if (command === "podcast_resolve")
    result = await resolveWebPodcast(String(args.url), signal);
  else if (command === "podcast_feed") result = await webPodcastFeed(String(args.url), signal);
  else if (
    ["podcast_state", "podcast_update", "article_state", "article_update"].includes(command)
  ) {
    if (!owner || args.source !== "server" || args.session !== owner.nativeSession)
      throw new Error("Session remplacée ou déconnectée.");
    const write = command.endsWith("_update");
    if (write && !["user", "admin"].includes(owner.account.role))
      throw new Error("Compte en lecture seule.");
    const data = await webPrivateTransaction(
      webPrivateKey(owner),
      signal,
      write
        ? (data) => mutateWebPrivateData(data, command, String(args.action), args.payload)
        : undefined,
    );
    result = command.startsWith("podcast_")
      ? data.podcasts
      : { version: 1, articles: data.articles };
  } else if (["personal_backup_read", "personal_backup_restore"].includes(command)) {
    if (!owner || args.source !== "server" || args.session !== owner.nativeSession)
      throw new Error("Session remplacée ou déconnectée.");
    const restore = command.endsWith("restore");
    if (restore && !["user", "admin"].includes(owner.account.role))
      throw new Error("Compte en lecture seule.");
    const backup = restore ? parsePersonalBackup(args.payload) : undefined;
    const data = await webPrivateTransaction(
      webPrivateKey(owner),
      signal,
      backup ? () => ({ podcasts: backup.podcasts, articles: backup.articles }) : undefined,
    );
    result = restore
      ? undefined
      : {
          origin: {
            source: "server",
            authority: owner.server,
            accountId: owner.account.id,
            name: owner.account.username,
          },
          ...data,
        };
  } else if (command === "podcast_download") {
    if (!owner) throw new Error("Connectez-vous pour télécharger un épisode.");
    const bytes = await publicBytes(String(args.url), signal);
    signal.throwIfAborted();
    result = webDownload(
      new Blob([bytes]),
      `${String(args.title)}${new URL(String(args.url)).pathname.match(/\.(mp3|m4a|aac|ogg|opus|flac|wav)$/i)?.[0] ?? ".audio"}`,
    );
  } else if (command === "note_export") {
    const reference = String(args.reference);
    const raw = demo
      ? demoRequest("/api/me/v1/annotation", { ref: reference }, "GET", null, demoOwner.server)
      : await session.request("/api/me/v1/annotation", { ref: reference }, "GET", null);
    const note = (raw as { annotation?: { note?: unknown } }).annotation?.note;
    if (typeof note !== "string" || !note.trim())
      throw new Error("Aucune note personnelle à télécharger.");
    signal.throwIfAborted();
    result = webDownload(note, `Note-${reference}.txt`);
  } else if (command === "aede_download") {
    const id = String(args.id);
    if (!/^[a-zA-Z0-9_-]{1,256}$/.test(id)) throw new Error("Liste M3U invalide.");
    const raw = (await session.request(
      `/api/me/v1/${id.startsWith("m3u-file-") ? "m3u-files" : "m3u"}/${id}`,
      {},
      "GET",
      null,
    )) as { content?: unknown };
    if (
      typeof raw.content !== "string" ||
      new TextEncoder().encode(raw.content).length > 8 * 1024 * 1024 ||
      raw.content.includes("\0")
    )
      throw new Error("Liste M3U invalide.");
    signal.throwIfAborted();
    result = webDownload(raw.content, `${id}.m3u`, "audio/x-mpegurl");
  } else if (command === "aede_download_spectrum") {
    const bytes = (await session.request(
      "/api/v1/artwork",
      { ref: String(args.reference), kind: "spectrum" },
      "GET",
      null,
      true,
    )) as ArrayBuffer;
    if (
      [137, 80, 78, 71, 13, 10, 26, 10].some((byte, index) => new Uint8Array(bytes)[index] !== byte)
    )
      throw new Error("Spectre PNG invalide.");
    signal.throwIfAborted();
    result = webDownload(new Blob([bytes], { type: "image/png" }), "Spectre.png");
  } else if (command === "aede_download_analysis") {
    const raw = await session.request(
      "/api/v1/analysis/report",
      { ref: String(args.reference) },
      "GET",
      null,
    );
    signal.throwIfAborted();
    result = webDownload(
      JSON.stringify(raw, null, 2),
      "Analyse-FlacCompagnon.json",
      "application/json",
    );
  } else if (command === "biography_cached")
    result = cachedWebBiography(String(args.language), String(args.title));
  else if (
    [
      "encyclopedia_search",
      "encyclopedia_article",
      "encyclopedia_title",
      "encyclopedia_translate",
    ].includes(command)
  )
    result = await webWikipedia(command, args, signal);
  else if (command === "artist_pdf_download") {
    if (
      !owner ||
      args.expectedSession !== owner.nativeSession ||
      !Array.isArray(args.bytes) ||
      args.bytes.length > 32 * 1024 * 1024 ||
      args.bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 255)
    )
      throw Error("Fiche PDF invalide ou trop volumineuse.");
    const bytes = new Uint8Array(args.bytes);
    if (
      new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-" ||
      !new TextDecoder().decode(bytes.subarray(-16)).trimEnd().endsWith("%%EOF")
    )
      throw Error("Fiche PDF invalide ou trop volumineuse.");
    const reference = String(args.reference);
    if (!reference.startsWith("artist:")) throw Error("Référence d’artiste invalide.");
    const detail = (await session.request("/api/v1/artist", { ref: reference }, "GET", null)) as {
      reference?: string;
      name?: string;
    };
    signal.throwIfAborted();
    if (
      owner !== session.current() ||
      detail.reference !== reference ||
      typeof detail.name !== "string"
    )
      throw Error("Session remplacée ou déconnectée.");
    result = webDownload(
      new Blob([bytes], { type: "application/pdf" }),
      `Fiche-artiste-${detail.name}.pdf`,
    );
  } else if (command === "encyclopedia_export")
    result = webDownload(String(args.document), `Biographie-${String(args.pageId)}.txt`);
  else if (["analysis_import", "theme_import", "preferences_import"].includes(command))
    result = await webImportJson();
  else if (["theme_export", "preferences_export"].includes(command))
    result = webDownload(
      String(args.document),
      command === "theme_export" ? "Theme-Phemios.json" : "Sauvegarde-Phemios.json",
      "application/json",
    );
  else if (command === "statistics_export")
    result = webDownload(
      String(args.document),
      "Statistiques-Phemios.csv",
      "text/csv;charset=utf-8",
    );
  else if (command === "external_open") {
    const address = publicMediaAddress(String(args.url), 8192);
    if (!address || address.protocol !== "https:")
      throw new Error("Adresse HTTPS publique invalide.");
    window.open(address.href, "_blank", "noopener,noreferrer");
  } else throw new Error("Cette fonction nécessite l’application desktop de Phémios.");
  return result as T;
}
window.addEventListener("pagehide", () => {
  player.stop();
  void session.logout();
});

// pagehide retires named credentials immediately. A BFCache restoration reuses the old
// frontend realm, so reload before showing its retained owner/transport as connected.
window.addEventListener("pageshow", (event) => {
  if (event.persisted) location.reload();
});

/** Original-file delivery only: browser folder copies never pretend to provide native conversion. */
export async function webOriginal(reference: string, signal: AbortSignal, omitHidden = false) {
  if (webMode() !== "demo") return session.original(reference, signal, omitHidden);
  const row = demoMusic.find((row) => `track:web-demo-${row.id}` === reference);
  if (!row) throw new Error("Fichier absent de la démonstration.");
  const response = await fetch(demoMedia(reference), {
    signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
    credentials: "omit",
    redirect: "error",
  });
  if (!response.ok) throw new Error("Fichier de démonstration indisponible.");
  return {
    bytes: (await boundedBody(response, 64 * 1024 * 1024)).buffer,
    components: [demoAuthor(row.author).name, row.album, row.file],
  };
}

/** A transfer shares immediate bridge logout retirement, even before frontend session reconciliation. */
export const webTransferSignal = (signal: AbortSignal) =>
  AbortSignal.any([signal, publicLife.signal]);
