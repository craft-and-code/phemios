import { createTidalReads, createTidalEntitlementRead } from "./tidal-reads";
import type {
  TidalLibrary,
  TidalPage,
  TidalRequest,
  TidalStatus,
  TidalEntitlementsResult,
} from "../components/TidalAlbums";
import type { RecognitionReply } from "../library/track-recognition";
import type { RadioTrack } from "../radio/now-playing";
import { aedeAvailability } from "../library/aede-availability";
import { aedeDiagnostics } from "../library/aede-diagnostics";
import { concertConfig } from "../concerts/config";
import { engineVersions } from "../library/product-versions";
import { wikipediaDocument } from "../encyclopedia/document";
import { t, type Language } from "../i18n";
import { nativeMessage } from "../i18n/native-message";
import { referenceSource, type SourceId } from "../library/sources";
import { applicationFaultLocation } from "./diagnostic-location";
import { invoke, isTauri, Channel, convertFileSrc } from "@tauri-apps/api/core";
import { version as appVersion } from "../../package.json";

/** Versioned bridge metadata; no music folders or credentials are exposed. */
export interface RuntimeInfo {
  bridgeVersion: number;
  name: string;
  version: string;
  native: boolean;
  capabilities?: readonly string[];
  shazamSymbol?: string;
  supportAvailable?: boolean;
  osAlarms?: { supported: boolean; wakeId: string | null; wakeSource?: SourceId | null };
  embedded?: { aede: string; flaccompagnon: string };
}

let diagnosticReady = false;

/** Browser previews stay offline and report their lack of native capabilities. */
export async function getRuntimeInfo(): Promise<RuntimeInfo> {
  if (!isTauri()) {
    return {
      bridgeVersion: 1,
      name: "Phémios",
      version: appVersion,
      native: false,
    };
  }
  const info = await invoke<RuntimeInfo>("runtime_info");
  if (info.bridgeVersion !== 1) {
    throw new Error(t("Incompatible Phémios desktop bridge. Update the application."));
  }
  diagnosticReady = info.capabilities?.includes("diagnostic_export") === true;
  return info.embedded !== undefined ? { ...info, embedded: engineVersions(info.embedded)! } : info;
}

/** All native data operations carry the bridge version and stay on typed IPC. */
export const isNative = () => isTauri();

/** Obtain a scoped media URL without exposing any account credential to the video element. */
export async function openAlbumVideo(
  reference: string,
  id: string,
  owner: import("../library/server").AccountSession,
  options: { extension: string; compatible: boolean; signal: AbortSignal },
) {
  if (!isNative()) return;
  const capabilities = (await getRuntimeInfo()).capabilities ?? [];
  const expanded = capabilities.includes("native_album_video_formats_v1");
  if (
    options.signal.aborted ||
    !capabilities.includes("native_album_video_ranges_v1") ||
    (options.compatible && !capabilities.includes("native_album_video_gstreamer_v1")) ||
    (!expanded && !/^(?:m4v|mp4)$/.test(options.extension))
  )
    return;
  const key = await nativeCall<string>("album_video_open", {
    reference,
    id,
    expectedSession: owner.nativeSession,
  });
  if (!/^[0-9a-f]{32}$/.test(key)) throw new Error(t("Cette vidéo ne peut pas être lue."));
  const release = () => {
    options.signal.removeEventListener("abort", release);
    void nativeCall("album_video_close", { key }).catch(() => {});
  };
  try {
    if (options.signal.aborted) {
      release();
      return;
    }
    options.signal.addEventListener("abort", release, { once: true });
    if (options.compatible) await nativeCall("album_video_prepare", { key });
    if (options.signal.aborted) return;
    const suffix = expanded && !options.compatible ? options.extension : "mp4";
    return {
      url: convertFileSrc(`${key}.${suffix}`, "phemios-video"),
      meterable: capabilities.includes("native_album_video_meter_v1"),
      release,
    };
  } catch (failure) {
    if (!options.signal.aborted) {
      release();
      throw failure;
    }
  }
}
/** Public provider services require the native bridge; component previews stay offline. */
export const hasWebServices = isNative;
async function nativeCall<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!isTauri()) {
    throw new Error(t("La connexion Aède nécessite l’application desktop."));
  }
  const started = performance.now();
  const event =
    command === "airplay_settings"
      ? args.pane === "displays"
        ? "airplay_display_settings"
        : "airplay_sound_settings"
      : command === "playback_control" && args.action === "dsp_profile"
        ? "dsp_apply_profile"
        : command === "playback_control" && args.action === "dsp_settings"
          ? "dsp_apply_settings"
          : command;
  if (
    (command.startsWith("playback_") && command !== "playback_state") ||
    command === "local_start" ||
    command === "airplay_settings" ||
    command === "hqplayer_connect" ||
    command === "hqplayer_disconnect"
  )
    recordDiagnostic(event, "started");
  try {
    const result = await invoke<T>(command, { version: 1, ...args });
    if (
      command !== "playback_state" &&
      !(command === "dvd" && (args.action as { kind?: string } | undefined)?.kind === "status")
    )
      recordDiagnostic(event, "ok", performance.now() - started);
    return result;
  } catch (error) {
    recordDiagnostic(event, "error", performance.now() - started);
    if (command === "hqplayer_connect" && typeof error === "string") {
      const cause = (
        {
          "Adresse HQPlayer invalide.": "invalid_address",
          "Adresse HQPlayer introuvable.": "unreachable",
          "HQPlayer nécessite une adresse locale ou réseau privé.": "invalid_address",
          "Impossible de joindre HQPlayer. Activez le contrôle réseau dans HQPlayer.":
            "unreachable",
          "Réponse HQPlayer inattendue.": "invalid_response",
          "Cette adresse ne répond pas comme HQPlayer.": "invalid_response",
          "Réponse XML HQPlayer invalide ou interrompue.": "invalid_response",
          "HQPlayer a refusé la commande.": "receiver_refused",
        } as Record<string, string>
      )[error];
      if (typeof cause === "string") recordDiagnostic("hqplayer_connection_failure", cause);
    }
    throw new Error(
      typeof error === "string" ? nativeMessage(error) : t("Opération native impossible."),
    );
  }
}
let authorizationId = 0;
type StreamingOwner = { source: SourceId; session: string };

function browserAuthorization(
  start: (requestId: number, result: Channel<string | null>) => Promise<void>,
  cancelCommand: string,
) {
  const requestId = ++authorizationId;
  const finished = new Promise<void>((resolve, reject) => {
    const result = new Channel<string | null>((failure) => {
      if (failure === null) resolve();
      else reject(new Error(t(failure)));
    });
    void start(requestId, result).catch(reject);
  });
  return {
    finished,
    cancel: () => {
      void nativeCall(cancelCommand, { requestId }).catch(() => {});
    },
  };
}

function authorizeTidal(clientId: string, account?: StreamingOwner) {
  return browserAuthorization(
    (requestId, result) =>
      account
        ? nativeCall("tidal_connect_start", { request: { requestId, clientId, account }, result })
        : nativeCall("tidal_test_start", { requestId, clientId, result }),
    "tidal_test_cancel",
  );
}

export interface QobuzAccount {
  status(): Promise<{ connected: boolean; configured: boolean }>;
  connect(): ReturnType<typeof browserAuthorization>;
  disconnect(): Promise<void>;
}

/** Only account state crosses IPC. The native client owns the browser callback and the token. */
export function qobuzAccount(source: SourceId, session: string): QobuzAccount {
  const account = { source, session };
  return {
    status: () => nativeCall("qobuz_status", { account }),
    connect: () =>
      browserAuthorization(
        (requestId, result) =>
          nativeCall("qobuz_connect_start", { request: { requestId, account }, result }),
        "qobuz_connect_cancel",
      ),
    disconnect: () => nativeCall("qobuz_disconnect", { account }),
  };
}

/** Start the legacy one-shot profile test without retaining tokens. */
export const testTidalConnection = (clientId: string) => authorizeTidal(clientId);

const tidalOwners = new Map<
  SourceId,
  { session: string; library: TidalLibrary; clear: () => void }
>();
function retireTidalOwner(source: SourceId, session?: string) {
  const owner = tidalOwners.get(source);
  if (owner && owner.session !== session) {
    owner.clear();
    tidalOwners.delete(source);
  }
}

// The public developer application ID is machine-local. OAuth tokens never cross this bridge.
const tidalClientIdKey = "phemios.tidal-client-id";
function rememberTidalClientId(value: string) {
  try {
    localStorage.setItem(tidalClientIdKey, value);
  } catch {
    // A browser storage failure cannot undo an authorized native session.
  }
}
function rememberedTidalClientId() {
  try {
    const value = localStorage.getItem(tidalClientIdKey);
    return value && /^[A-Za-z0-9._~-]{1,128}$/.test(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Retain the exact native account through OAuth, pagination and Keychain deletion. */
export function tidalCollection(
  source: SourceId,
  session: string,
  status?: 1 | 2,
  entitlements = false,
): TidalLibrary {
  retireTidalOwner(source, session);
  const existing = tidalOwners.get(source);
  if (existing && Boolean(existing.library.entitlements) === entitlements) return existing.library;
  existing?.clear();
  const account = { source, session };
  const reads = createTidalReads((query: TidalRequest, cursor?: string) =>
    query.kind === "albums"
      ? nativeCall<TidalPage | null>("tidal_albums", { account, cursor })
      : nativeCall<TidalPage | null>("tidal_catalogue", { request: { account, query, cursor } }),
  );
  const rights = entitlements
    ? createTidalEntitlementRead(() =>
        nativeCall<TidalEntitlementsResult | null>("tidal_entitlements", { account }),
      )
    : undefined;
  const clear = () => {
    reads.clear();
    rights?.clear();
  };
  const library: TidalLibrary = {
    connect: (clientId) => {
      const actions = authorizeTidal(clientId, account);
      return {
        ...actions,
        finished: actions.finished.then(() => {
          rememberTidalClientId(clientId);
          clear();
        }),
      };
    },
    albums: (cursor) => reads.read({ kind: "albums" }, cursor),
    catalogue: reads.read,
    cached: reads.cached,
    rememberedClientId: rememberedTidalClientId,
    ...(rights && { entitlements: rights.read }),
    ...(status && {
      status: async () => {
        const current: TidalStatus =
          status === 2
            ? await nativeCall<TidalStatus>("tidal_connection_status", { account })
            : { connected: await nativeCall<boolean>("tidal_status", { account }) };
        if (current.clientId) rememberTidalClientId(current.clientId);
        if (!current.connected) clear();
        return current;
      },
    }),
    disconnect: async () => {
      await nativeCall<void>("tidal_disconnect", { account });
      clear();
    },
  };
  tidalOwners.set(source, { session, library, clear });
  return library;
}

const nativeSessions: Partial<Record<SourceId, string>> = {};
const sessionOperations: Record<SourceId, number> = { local: 0, server: 0 };
/** An opaque non-secret process ticket binds queued IPC to its original session, not a caller-supplied owner. */
function rememberNativeSession(
  source: SourceId,
  account: import("../library/server").AccountSession,
) {
  if (typeof account.nativeSession === "string") nativeSessions[source] = account.nativeSession;
  else delete nativeSessions[source];
  retireTidalOwner(source, nativeSessions[source]);
  aedeAvailability.owner(source, nativeSessions[source]);
  aedeDiagnostics.owner(source, nativeSessions[source]);
}
/** Recover only a process-owned login; a newer login/logout always retires this read. */
export async function restoreAedeSession(
  source: SourceId,
): Promise<import("../library/server").AccountSession | undefined> {
  const operation = sessionOperations[source];
  const runtime = await getRuntimeInfo();
  if (
    operation !== sessionOperations[source] ||
    !runtime.capabilities?.includes("native_session_read")
  )
    return;
  const value = await nativeCall<import("../library/server").AccountSession | null>(
    "aede_session",
    { source },
  );
  if (operation !== sessionOperations[source]) return;
  if (value === null) {
    delete nativeSessions[source];
    retireTidalOwner(source);
    aedeAvailability.owner(source);
    aedeDiagnostics.owner(source);
    return;
  }
  if (
    !value ||
    typeof value.nativeSession !== "string" ||
    !/^\d+$/.test(value.nativeSession) ||
    typeof value.server !== "string" ||
    !value.server ||
    !value.account ||
    typeof value.account.id !== "string" ||
    !value.account.id ||
    typeof value.account.username !== "string" ||
    !value.account.username ||
    !["admin", "user", "auditor"].includes(value.account.role)
  )
    throw new Error(t("Session native indisponible."));
  rememberNativeSession(source, value);
  return value;
}
/** An imported public certificate applies only to this explicit local login. */
export interface LocalServerProfile {
  format: "aede-local-server";
  version: 1;
  address: string;
  username: string;
  certificate: number[];
}
export const importLocalServerProfile = () =>
  nativeCall<LocalServerProfile | null>("aede_import_profile");
export async function loginAede(
  server: string,
  username: string,
  password: string,
  certificate?: number[],
) {
  const operation = ++sessionOperations.server;
  const account = await nativeCall<import("../library/server").AccountSession>("aede_login", {
    server,
    username,
    password,
    ...(certificate ? { certificate } : {}),
  });
  if (operation !== sessionOperations.server)
    throw new Error(t("Session remplacée ou déconnectée. Reconnectez-vous."));
  rememberNativeSession("server", account);
  return account;
}
export const downloadAede = (
  id: string,
  source: SourceId = requestSource,
  owner?: import("../library/server").AccountSession,
) =>
  nativeCall<string>("aede_download", {
    id,
    source,
    expectedSession: owner ? owner.nativeSession : nativeSessions[source],
  });
/** Open only a catalog-selected PDF through the native session and the OS default viewer. */
export const openAlbumBooklet = (
  reference: string,
  id: string,
  owner: import("../library/server").AccountSession,
) => nativeCall<void>("aede_open_booklet", { reference, id, expectedSession: owner.nativeSession });
/** Fetch the server-selected complete report and save it under the native Downloads folder. */
export const downloadAnalysisAede = (reference: string) =>
  nativeCall<string>("aede_download_analysis", { reference });
export function logoutAede(source: SourceId = "server") {
  sessionOperations[source]++;
  delete nativeSessions[source];
  retireTidalOwner(source);
  aedeAvailability.owner(source);
  aedeDiagnostics.owner(source);
  return nativeCall<void>("aede_logout", source === "server" ? undefined : { source });
}
export async function loginLocalAccount(username: string, password: string) {
  const operation = ++sessionOperations.local;
  const account = await nativeCall<import("../library/server").AccountSession>("local_login", {
    username,
    password,
  });
  if (operation !== sessionOperations.local)
    throw Error(t("Session remplacée ou déconnectée. Reconnectez-vous."));
  rememberNativeSession("local", account);
  return account;
}
/** Replace the default account credentials while preserving its stable personal owner. */
export async function initializeLocalAccount(
  username: string,
  password: string,
  owner: import("../library/server").AccountSession,
) {
  const operation = ++sessionOperations.local;
  const account = await nativeCall<import("../library/server").AccountSession>(
    "local_initialize_account",
    {
      username,
      password,
      expectedSession: owner.nativeSession,
    },
  );
  if (operation !== sessionOperations.local)
    throw Error(t("Session remplacée ou déconnectée. Reconnectez-vous."));
  rememberNativeSession("local", account);
  return account;
}
export const syncAede = (source: SourceId = requestSource) =>
  reachableCall<unknown>(source, nativeSessions[source], "aede_sync", { source });
/** Do not replay mutations; only publish availability for the login captured before IPC. */
async function reachableCall<T>(
  source: SourceId,
  ticket: string | undefined,
  command: string,
  args: Record<string, unknown>,
): Promise<T> {
  try {
    const result = await nativeCall<T>(command, args);
    aedeAvailability.success(source, ticket);
    return result;
  } catch (failure) {
    aedeAvailability.failure(source, ticket, failure);
    if (
      command === "aede_request" &&
      typeof args.method === "string" &&
      typeof args.path === "string"
    )
      aedeDiagnostics.failure(source, ticket, args.method, args.path, failure);
    throw failure;
  }
}
/** Clear only disposable remote data; older running hosts must be updated explicitly. */
export async function clearServerCache(current: () => boolean = () => true) {
  if (!current()) throw new Error(t("Effacement annulé : la connexion au serveur a changé."));
  if (!(await getRuntimeInfo()).capabilities?.includes("server_cache_clear"))
    throw new Error(t("Mettez à jour puis redémarrez Phémios pour vider le cache serveur."));
  if (!current()) throw new Error(t("Effacement annulé : la connexion au serveur a changé."));
  return nativeCall<void>("aede_clear_server_cache");
}
export type ImageCacheAction =
  | { kind: "status" }
  | { kind: "limit"; mib: number }
  | { kind: "clear" }
  | { kind: "refresh_artist"; reference: string };
export interface ImageCacheUsage {
  usedBytes: number;
  limitMib: number;
  maxMib: number;
}
/** Device-local controls require the additive native bridge capability. */
export async function manageImageCache(action: ImageCacheAction): Promise<ImageCacheUsage> {
  if (
    !(await getRuntimeInfo()).capabilities?.includes(
      action.kind === "refresh_artist" ? "image_cache_artist_refresh_v1" : "image_cache_v1",
    )
  )
    throw new Error(t("Mettez à jour puis redémarrez Phémios pour gérer le cache des images."));
  return nativeCall<ImageCacheUsage>("aede_image_cache", { action });
}
export const cachedAede = (source: SourceId = "server") =>
  nativeCall<unknown | null>("aede_cache", { source });
export const artworkAede = (reference: string, kind: string, expectedSession?: string) =>
  nativeCall<ArrayBuffer>("aede_artwork", {
    reference,
    kind,
    ...(expectedSession ? { expectedSession } : {}),
  });
/** Full-window viewers consume original bytes and never report a cached thumbnail as the source. */
export async function originalArtworkAede(
  reference: string,
  kind: string,
  expectedSession: string,
) {
  if (!(await getRuntimeInfo()).capabilities?.includes("original_artwork_v1"))
    throw Error(t("Mettez à jour puis redémarrez Phémios pour afficher l’image originale."));
  return nativeCall<ArrayBuffer>("aede_artwork", {
    reference,
    kind,
    expectedSession,
    original: true,
  });
}
export function requestAede<T>(
  path: string,
  query: Record<string, string> = {},
  method = "GET",
  body: unknown = null,
  source: SourceId = requestSource,
  expectedAccount?: import("../library/server").AccountSession,
): Promise<T> {
  const entity =
    query.ref ??
    query.reference ??
    query.track ??
    (body && typeof body === "object"
      ? ((body as Record<string, unknown>).release ??
        (body as Record<string, unknown>).reference ??
        (body as Record<string, unknown>).track)
      : undefined);
  const origin = typeof entity === "string" ? referenceSource(entity) : source;
  const expectedSession = expectedAccount ? expectedAccount.nativeSession : nativeSessions[origin];
  return reachableCall<T>(origin, expectedSession, "aede_request", {
    path,
    query,
    method,
    body,
    source: origin,
    ...(expectedSession ? { expectedSession } : {}),
  });
}

/** Optical access uses only opaque, previously discovered native selectors. */
export const scanCd = (id?: string) => nativeCall<unknown>("cd_scan", { id });
/** Optional public metadata accepts only the already admitted optical token. */
export const identifyCd = (token: string) => nativeCall<unknown>("cd_identify", { token });
/** Only the native file dialog can choose a CUE path and admit its bounded relative BIN files. */
export const openCdImage = () => nativeCall<string | null>("cd_open_image");
export const ejectCd = (id: string) => nativeCall<unknown>("cd_eject", { id });
export const startCd = (
  token: string,
  tracks: readonly string[],
  device: string,
  index: number,
  policy: string,
  profile: string,
) => nativeCall<void>("cd_start", { token, tracks, device, index, policy, profile });

export const playbackState = () => nativeCall<unknown>("playback_state");
export const playbackOutputs = (policy = "without-effects") =>
  nativeCall<unknown>("playback_devices", { policy });
export const playbackStart = (
  tracks: readonly string[],
  device: string,
  index: number,
  policy = "without-effects",
  resume?: { positionMs: number; order: readonly number[]; shuffled: boolean },
  fadeIn = false,
) =>
  nativeCall<unknown>("playback_start", {
    tracks,
    device,
    index,
    policy,
    ...(resume ? { resume } : {}),
    ...(fadeIn ? { fadeIn } : {}),
    expectedSession: nativeSessions[tracks[0] ? referenceSource(tracks[0]) : requestSource],
  });
/** Append exact occurrences to the captured native queue, never restarting the current output. */
export const playbackAppend = (queueId: number, expectedTotal: number, tracks: readonly string[]) =>
  nativeCall<void>("playback_append", {
    tracks,
    queueId,
    expectedTotal,
    expectedSession: nativeSessions[tracks[0] ? referenceSource(tracks[0]) : requestSource],
  });
export const playbackControl = (action: string, value: unknown = null) =>
  nativeCall<unknown>("playback_control", { action, value });

/** Save the authenticated server-selected spectrum without exposing filesystem writes. */
export const downloadSpectrumAede = (reference: string) =>
  nativeCall<string>("aede_download_spectrum", { reference });

/** Explicit external radio requests never reuse Aède authority or credentials. */
export const searchRadio = (
  name: string,
  country: string,
  tag: string,
  offset: number,
  secureOnly: boolean,
) => nativeCall<unknown>("radio_search", { name, country, tag, offset, secureOnly });
/** UUID-bound public logo bytes, validated as a passive image by the presentation host. */
export const radioImage = (uuid: string) => nativeCall<ArrayBuffer>("radio_image", { uuid });
export const radioStatistics = () => nativeCall<unknown>("radio_statistics");
export const resolveRadio = (uuid: string, fresh = false) =>
  nativeCall<unknown>("radio_resolve", { uuid, fresh });
// Radio command support is fixed by this native process, even as the selected station changes.
let radioCapabilities: Promise<readonly string[]> | undefined;
function readRadioCapabilities() {
  return (radioCapabilities ??= getRuntimeInfo()
    .then((info) => info.capabilities ?? [])
    .catch((error: unknown) => {
      radioCapabilities = undefined;
      throw error;
    }));
}
/** Artwork is requested only by the active radio presentation and never by the sound callback. */
export async function radioStoreListing(
  artist: string,
  title: string,
  album: string,
  country: string,
) {
  if (!isNative() || !(await readRadioCapabilities()).includes("radio_store_listing")) return null;
  return nativeCall<{ artwork: string; url: string; kind?: "artist" } | null>(
    "radio_store_listing",
    {
      artist,
      title,
      album,
      country,
    },
  );
}
export async function radioHeadlinesAvailable() {
  return isNative() && (await readRadioCapabilities()).includes("radio_headlines");
}

/** Prefer structured broadcast facts and retain compatibility with the previous native probe. */
export async function readRadioNowPlaying(uuid: string): Promise<RadioTrack | null> {
  if (!isNative()) return null;
  const capabilities = await readRadioCapabilities();
  if (capabilities.includes("radio_current_track"))
    return nativeCall<RadioTrack | null>("radio_current_track", { uuid });
  if (!capabilities.includes("radio_now_playing")) return null;
  const title = (await nativeCall<string | null>("radio_now_playing", { uuid }))?.trim();
  return title ? { title, source: "icy" } : null;
}

/** Public RSS is read through the desktop bridge because the provider does not expose CORS. */
export async function readRadioHeadlines(
  country: string,
  language: string,
  query?: string,
): Promise<string> {
  if (!isNative()) return "";
  const capabilities = await readRadioCapabilities();
  if (!capabilities.includes(query === undefined ? "radio_headlines" : "radio_headlines_search"))
    return "";
  return nativeCall<string>("radio_headlines", { country, language, query });
}

let requestSource: SourceId = "server";
/** Only ownerless requests use the explicitly selected personal-library scope. */
export function setRequestSource(source: SourceId) {
  requestSource = source;
}
export interface LocalStatus {
  interactive_login?: boolean;
  enabled: boolean;
  running: boolean;
  roots: { path: string; available: boolean; mount: string | null }[];
  keys: { fanart: boolean; acoustid_user?: boolean; discogs?: boolean };
}
export const localStatus = () => nativeCall<LocalStatus>("local_status");
export async function startLocal() {
  const operation = ++sessionOperations.local;
  const account = await nativeCall<import("../library/server").AccountSession>("local_start");
  if (operation !== sessionOperations.local)
    throw new Error(t("Session remplacée ou déconnectée. Reconnectez-vous."));
  rememberNativeSession("local", account);
  return account;
}
export function stopLocal() {
  sessionOperations.local++;
  delete nativeSessions.local;
  retireTidalOwner("local");
  aedeAvailability.owner("local");
  aedeDiagnostics.owner("local");
  return nativeCall<void>("local_stop");
}
export const pickLocalRoots = (owner: import("../library/server").AccountSession) =>
  nativeCall<boolean | null>("local_pick_roots", { expectedSession: owner.nativeSession });
/** Pick candidates only; exclusions are then applied explicitly to the captured local session. */
export async function pickLocalExclusions(current: () => boolean = () => true) {
  if (!current()) return [];
  if (!(await getRuntimeInfo()).capabilities?.includes("local_exclusion_picker"))
    throw new Error(
      t("Mettez à jour puis redémarrez Phémios pour sélectionner les dossiers exclus."),
    );
  if (!current()) return [];
  return nativeCall<string[]>("local_pick_exclusions");
}
export const scanLocal = (full: boolean, threads: number) =>
  nativeCall<{ task_id: number; status: "queued" }>("local_scan", { full, threads });
export const localRootAction = (path: string, action: "remove" | "exclude" | "include") =>
  nativeCall<void>("local_root_action", { path, action });
export const saveLocalKeys = (
  fanart: string,
  removeFanart: boolean,
  acoustidUser: { value: string; remove: boolean } | null = null,
) => nativeCall<void>("local_keys", { fanart, removeFanart, acoustidUser });

/** Retain the device-local token without returning a stored credential to the WebView. */
export const saveDiscogsToken = (token: string, remove = false) =>
  nativeCall<void>("local_discogs", { token, remove });

/** Automatic missing covers follow the user's chosen policy; credentials stay on their Aède source. */
export async function missingCoverAede(
  artist: string,
  group: string,
  download: boolean,
  expectedSession?: string,
) {
  if (expectedSession) await requireArtistReportImages();
  return nativeCall<ArrayBuffer>("aede_missing_cover", {
    artist,
    group,
    download,
    expectedSession: expectedSession ?? null,
  });
}

/** Read mounted player/card/drive destinations; this command cannot mount or write them. */
export const discoverPlayers = () => nativeCall<unknown>("players_discover");
/** Grant a destination through the native dialog only; cancellation leaves the current selection intact. */
export const pickTransferFolder = () => nativeCall<unknown | null>("transfer_pick_folder");
/** Forget a manual destination token without deleting its directory or files. */
export const forgetTransferFolder = (id: string) =>
  nativeCall<void>("transfer_forget_folder", { id });
/** Eject only an opaque native-discovered destination; never accepts an OS path. */
export const ejectPlayer = (id: string) => nativeCall<void>("players_eject", { id });

/** Resolve a public Apple Podcasts share to RSS without passing Aède credentials. */
export const resolvePodcastFeed = (url: string) => nativeCall<string>("podcast_resolve", { url });

/** Explicit, bounded public RSS retrieval has no access to Aède credentials. */
export const readPodcastFeed = (url: string) => nativeCall<string>("podcast_feed", { url });

/** Native dialogs restrict theme exchange to a bounded user-selected JSON document. */
/** Read one user-selected JSON report without importing it into the catalogue. */
export const importAnalysis = () => nativeCall<string | null>("analysis_import");
export const importTheme = () => nativeCall<string | null>("theme_import");
export const exportTheme = (document: string) =>
  nativeCall<string | null>("theme_export", { document });

/** Save the complete CSV only to a native user-selected destination. */
export const exportStatistics = (
  document: string,
  source: SourceId,
  account?: import("../library/server").AccountSession,
) => {
  if (account && !account.nativeSession) return Promise.reject(new Error(t("Session invalide.")));
  return nativeCall<string | null>("statistics_export", {
    document,
    source,
    session: account?.nativeSession,
  });
};

/** Explicit LAN HQPlayer probe, independent of Aède authentication and local audio processing. */
export const connectHqPlayer = (
  host: string,
  port: number,
  mappings: readonly { from: string; to: string }[],
) =>
  nativeCall<{ connected: boolean; product: string; version: string; name: string }>(
    "hqplayer_connect",
    { host, port, mappings },
  );
export const disconnectHqPlayer = () => nativeCall<void>("hqplayer_disconnect");

/** Explicit episode download streams directly to system Downloads, without overwriting prior files. */
export const downloadPodcastEpisode = (url: string, title: string) =>
  nativeCall<string>("podcast_download", {
    url,
    title,
    source: requestSource,
    expectedSession: nativeSessions[requestSource],
  });

/** Explicit public Wikipedia search, independent of library/account authority. */
export const searchEncyclopedia = (language: import("../i18n").Language, query: string) =>
  nativeCall<unknown>("encyclopedia_search", { language, query });
/** Read one public main-namespace page as bounded plain text, never executable HTML. */
export const readEncyclopedia = (language: import("../i18n").Language, pageId: number) =>
  nativeCall<unknown>("encyclopedia_article", { language, pageId });

/** Read only a public retained biography; never dispatch a network request. */
export const readCachedBiography = (language: import("../i18n").Language, title: string) =>
  nativeCall<unknown | null>("biography_cached", { language, title });
/** Read the exact attributed title, resolving canonical redirects without a name search. */
export const readEncyclopediaTitle = (language: import("../i18n").Language, title: string) =>
  nativeCall<unknown>("encyclopedia_title", { language, title });

/** Open one of the two system-owned AirPlay routing panels on a capable Mac. */
export const openAirPlaySettings = (pane: "sound" | "displays") =>
  nativeCall<void>("airplay_settings", { pane });
/** Explicit source-link activation uses a bounded HTTPS-only native browser handoff. */
/** A one-shot native capture reports its terminal outcome separately from command admission. */
export function startRecognition(requestId: number): Promise<RecognitionReply> {
  return new Promise((resolve, reject) => {
    const result = new Channel<RecognitionReply>(resolve);
    void nativeCall("recognition_start", { requestId, result }).catch(reject);
  });
}
export const cancelRecognition = (requestId: number) =>
  nativeCall<void>("recognition_cancel", { requestId });

export const openExternalLink = (url: string) => nativeCall<void>("external_open", { url });

/** Follow a verified interlanguage link rather than searching by the displayed article title. */
export const translateEncyclopedia = (
  language: import("../i18n").Language,
  pageId: number,
  target: import("../i18n").Language,
) => nativeCall<unknown>("encyclopedia_translate", { language, pageId, target });

/** Export the already-read edition under native Downloads; no arbitrary destination or network request. */
export const downloadEncyclopedia = (
  article: import("../encyclopedia/wikipedia").WikipediaArticle,
) =>
  nativeCall<string>("encyclopedia_export", {
    language: article.language,
    pageId: article.pageId,
    document: wikipediaDocument(article),
  });

/** Device-private provider configuration returns only its presence, never the retained key. */
export const configureConcerts = (key: string | null = null, remove = false) =>
  nativeCall<unknown>("concerts_config", { key, remove }).then(concertConfig);
/** Explicit fixed-provider page lookup independent of library login. */
export const searchConcerts = (artist: string, page: number) =>
  nativeCall<unknown>("concerts_events", { artist, page });
export async function configureTicketmaster(key: string | null = null, remove = false) {
  const value = await nativeCall<{ source?: unknown; ready?: unknown }>("ticketmaster_config", {
    key,
    remove,
  });
  if (value?.source !== "Ticketmaster" || typeof value.ready !== "boolean")
    throw new Error(t("Mettez à jour Phémios pour utiliser Ticketmaster."));
  return { ready: value.ready };
}

/** Explicit nearby queries only send an approximate position to the selected provider. */
export const searchNearbyConcerts = (
  provider: "jambase" | "ticketmaster",
  latitude: number,
  longitude: number,
) => nativeCall<unknown>("concerts_events", { provider, page: 0, location: [latitude, longitude] });

/** Explicit native dialogs exchange bounded preferences and reviewed per-account personal backups. */
export const importPreferences = () => nativeCall<string | null>("preferences_import");
export const exportPreferences = (
  document: string,
  source?: SourceId,
  account?: import("../library/server").AccountSession,
) =>
  nativeCall<string | null>("preferences_export", {
    document,
    source,
    session: account?.nativeSession,
  });

/** Native identity selects the private podcast document; IPC supplies no account identifier or path. */
export function readPodcastState(
  source: SourceId,
  account: import("../library/server").AccountSession,
) {
  if (!account.nativeSession) return Promise.reject(new Error(t("Session invalide.")));
  return nativeCall<unknown>("podcast_state", { source, session: account.nativeSession });
}
/** Apply only a captured-session private podcast mutation. */
export function updatePodcastState(
  action: "save" | "remove" | "mark" | "unmark" | "cover" | "position",
  payload: unknown,
  source: SourceId,
  account: import("../library/server").AccountSession,
) {
  if (!account.nativeSession) return Promise.reject(new Error(t("Session invalide.")));
  return nativeCall<unknown>("podcast_update", {
    action,
    payload,
    source,
    session: account.nativeSession,
  });
}

/** Read retained articles using only the captured process ticket and actual native source. */
export function readArticleState(
  source: SourceId,
  account: import("../library/server").AccountSession,
) {
  if (!account.nativeSession) return Promise.reject(new Error(t("Session invalide.")));
  return nativeCall<unknown>("article_state", { source, session: account.nativeSession });
}
/** Save/remove one article under exact native generation; no owner or pathname crosses IPC. */
export function updateArticleState(
  action: "save" | "remove",
  payload: unknown,
  source: SourceId,
  account: import("../library/server").AccountSession,
) {
  if (!account.nativeSession) return Promise.reject(new Error(t("Session invalide.")));
  return nativeCall<unknown>("article_update", {
    action,
    payload,
    source,
    session: account.nativeSession,
  });
}

/** Personal backup admission always captures the connected native account generation. */
export function readPersonalBackup(
  source: SourceId,
  account: import("../library/server").AccountSession,
) {
  if (!account.nativeSession)
    throw new Error(t("Session remplacée ou déconnectée. Reconnectez-vous."));
  return nativeCall<unknown>("personal_backup_read", { source, session: account.nativeSession });
}
/** Explicitly reviewed restoration adds data only to the captured destination account. */
export function restorePersonalBackup(
  payload: unknown,
  source: SourceId,
  account: import("../library/server").AccountSession,
) {
  if (!account.nativeSession)
    throw new Error(t("Session remplacée ou déconnectée. Reconnectez-vous."));
  return nativeCall<void>("personal_backup_restore", {
    source,
    session: account.nativeSession,
    payload,
  });
}
/** Export the server-confirmed note for this exact source/session, never an unsaved draft. */
export function downloadNoteAede(reference: string) {
  const source = referenceSource(reference);
  return nativeCall<string>("note_export", { reference, expectedSession: nativeSessions[source] });
}

/** Reveal only a registered native destination; arbitrary UI paths are refused. */
export async function revealTransferFolder(id: string) {
  if (!(await getRuntimeInfo()).capabilities?.includes("transfer_reveal"))
    throw Error(t("Mettez à jour Phémios pour ouvrir une destination dans le système."));
  return nativeCall<void>("transfer_reveal", { id });
}
/** Publish a bounded rendered listening card in native Downloads. */
export async function downloadShareCard(blob: Blob) {
  if (blob.size > 4 * 1024 * 1024 || blob.type !== "image/png")
    throw Error(t("Image de partage invalide ou trop volumineuse."));
  if (!(await getRuntimeInfo()).capabilities?.includes("share_card_download"))
    throw Error(t("Mettez à jour Phémios pour enregistrer la carte de partage."));
  return nativeCall<string>("share_card_download", {
    bytes: Array.from(new Uint8Array(await blob.arrayBuffer())),
  });
}

/** Destination selectors and preview tickets are issued natively; source files never enter JavaScript. */
export const prepareTransfer = async (
  destination: string,
  references: readonly string[],
  options: import("../library/transfers").TransferOptions,
  destinations?: readonly string[],
) => {
  const expectedSessions = { ...nativeSessions };
  if (
    destinations &&
    destinations.length > 1 &&
    !(await getRuntimeInfo()).capabilities?.includes("parallel_transfer_destinations")
  )
    throw Error(t("Mettez à jour Phémios pour transférer vers plusieurs destinations."));
  return nativeCall<import("../library/transfers").TransferPreview>("transfer_prepare", {
    destination,
    references,
    options,
    ...(destinations && destinations.length > 1 ? { destinations } : {}),
    expectedSessions,
  });
};
/** Only a reviewed preview can start one retained native transfer. */
export const startTransfer = (id: string) => nativeCall<unknown>("transfer_start", { id });
export const transferStatus = () =>
  nativeCall<import("../library/transfers").TransferStatus>("transfer_status");
export const cancelTransfer = () => nativeCall<void>("transfer_cancel");

/** Begin a new native display lease scope; a replaced controller cannot retain an older scope. */
export const openAwakeScope = () => nativeCall<string>("awake_open");
/** Renew or release this exact scope; native expiry bounds lost UI/controller updates. */
export const updateAwakeScope = (scope: string, active: boolean) =>
  nativeCall<void>("awake_update", { scope, active });

/** Read/change only the selected native endpoint; the observed identity guards default-output changes. */
export const playbackDeviceVolume = (device: string, expectedDevice?: string, scalar?: number) =>
  nativeCall<unknown>("playback_device_volume", {
    device,
    ...(expectedDevice === undefined ? {} : { expectedDevice }),
    ...(scalar === undefined ? {} : { scalar }),
  });

/** Read a bounded native-dialog-selected WAV/FLAC impulse; no filesystem path enters JavaScript. */
export const playbackImportImpulse = () => nativeCall<boolean>("playback_impulse", {});

/** One opaque profile boundary; new core DSP fields need no new IPC command. */
export const playbackProfile = (
  profile: string | null = null,
  base: string | null = null,
  responseRate: number | null = null,
  operation: string | null = null,
) =>
  nativeCall<string>("playback_profile", {
    profile,
    base,
    ...(responseRate === null ? {} : { responseRate }),
    ...(operation === null ? {} : { operation }),
  });

/** Local-user library operations are validated and persisted entirely by Aède. */
export const playbackPresets = (request: string) =>
  nativeCall<string>("playback_presets", { request });

/** OS actions accept only a current local engine selector, never a frontend path. */
export const libraryFolderAction = (
  id: string,
  action: "open" | "reveal" | "reveal-file",
  source: SourceId,
  account: import("../library/server").AccountSession,
) =>
  reachableCall<void>(source, account.nativeSession, "library_folder_action", {
    id,
    action,
    source,
    expectedSession: account.nativeSession,
  });

/** Stream an opaque library file through the current source into native Downloads. */
export const libraryFolderDownload = (
  id: string,
  source: SourceId,
  account: import("../library/server").AccountSession,
) =>
  reachableCall<string>(source, account.nativeSession, "library_folder_download", {
    id,
    source,
    expectedSession: account.nativeSession,
  });

/** A private IPC channel needs no broad event, window or filesystem plugin permissions. */
export async function listenForPlaybackClose(
  callback: (ticket: number) => Promise<void>,
): Promise<() => Promise<void>> {
  const runtime = await getRuntimeInfo();
  if (!runtime.capabilities?.includes("native_playback_resume")) return async () => {};
  const channel = new Channel<number>();
  channel.onmessage = (ticket) => {
    void callback(ticket);
  };
  const ticket = await nativeCall<number>("playback_close_listen", { channel });
  return () => nativeCall<void>("playback_close_unlisten", { ticket });
}
export const finishPlaybackClose = (ticket: number) =>
  nativeCall<void>("playback_finish_close", { ticket });

export type MediaKey = "toggle" | "play" | "pause" | "next" | "previous" | "stop";

/** macOS delivers session commands through a dedicated main-window channel. */
export async function listenForMediaKeys(callback: (action: MediaKey) => void): Promise<boolean> {
  if (!(await getRuntimeInfo()).capabilities?.includes("media_keys_v1")) return false;
  const channel = new Channel<MediaKey>();
  channel.onmessage = callback;
  await nativeCall<void>("media_keys_listen", { channel });
  return true;
}

/** The macOS video window sends its keys and bar input here; other hosts have neither. */
export async function listenForDvdControls(callback: (input: unknown) => void): Promise<void> {
  if (!(await getRuntimeInfo()).capabilities?.includes("dvd_window_controls_v1")) return;
  const channel = new Channel<unknown>();
  channel.onmessage = callback;
  await nativeCall<void>("dvd_controls", { channel });
}

export const publishMediaKeys = (title: string | null, playing: boolean, canResume = false) =>
  nativeCall<void>("media_keys_update", { title, playing, canResume });

/** System menus and dialog titles follow the interface language while running. */
export const nativeLanguageSupported = async () =>
  (await getRuntimeInfo()).capabilities?.includes("interface_language_v1") === true;
export const publishNativeLanguage = (language: Language) =>
  nativeCall<void>("interface_language", { language });

/** Narrow main-window placement operations; native code validates and fits connected screens. */
export const readWindowPlacement = () => nativeCall<unknown | null>("window_placement_read");
export const applyWindowPlacement = (
  placement: import("../library/window-placement-model").WindowPlacement,
) => nativeCall<void>("window_placement_apply", { placement });

/** Subscription URLs are sent only on explicit addition and remain in the native private store. */
export const calendarSources = (
  source: SourceId,
  owner: import("../library/server").AccountSession,
  change?: { id?: number; name?: string; url?: string },
) => nativeCall<unknown>("calendar_sources", { source, session: owner.nativeSession, ...change });
export const calendarFeed = (
  source: SourceId,
  owner: import("../library/server").AccountSession,
  id: number,
) => nativeCall<string>("calendar_feed", { source, session: owner.nativeSession, id });

/** Only an opaque alarm id and date cross the authenticated native job bridge. */
export const alarmJob = (
  source: SourceId,
  owner: import("../library/server").AccountSession,
  id: string,
  at?: number,
) => nativeCall<void>("alarm_job", { source, session: owner.nativeSession, id, at: at ?? null });

/** Diagnostic transport never sends command arguments, credentials or raw errors. */
export function recordDiagnostic(command: string, outcome = "error", elapsedMs = 0): void {
  if (
    !isTauri() ||
    command.startsWith("diagnostic_") ||
    (!diagnosticReady && command !== "frontend_error" && command !== "unhandled_rejection")
  )
    return;
  void invoke<void>("diagnostic_event", {
    version: 1,
    command,
    outcome,
    elapsedMs: Math.max(0, Math.round(elapsedMs)),
  }).catch(() => {});
}
/** Application-wide fault labels survive view changes, without retaining exception text. */
export function listenDiagnosticFaults(): () => void {
  if (!isTauri()) return () => {};
  const error = (event: ErrorEvent) => {
    const source = applicationFaultLocation(
      event.error instanceof Error ? event.error.stack : undefined,
      window.location.href,
    ) ?? {
      file: event.filename.split(/[?#]/, 1)[0]?.split(/[\\/]/).at(-1) ?? "",
      line: event.lineno,
      column: event.colno,
    };
    void invoke<void>("diagnostic_event", {
      version: 1,
      command: "frontend_error",
      outcome: "error",
      elapsedMs: 0,
      errorKind: event.error instanceof Error ? event.error.name : "",
      ...source,
    }).catch(() => {});
  };
  const rejection = (event: PromiseRejectionEvent) => {
    const error = event.reason instanceof Error ? event.reason : undefined;
    void invoke<void>("diagnostic_event", {
      version: 1,
      command: "unhandled_rejection",
      outcome: "error",
      elapsedMs: 0,
      errorKind: error?.name ?? "",
      ...applicationFaultLocation(error?.stack, window.location.href),
    }).catch(() => {});
  };
  window.addEventListener("error", error);
  window.addEventListener("unhandledrejection", rejection);
  return () => {
    window.removeEventListener("error", error);
    window.removeEventListener("unhandledrejection", rejection);
  };
}
export interface DiagnosticStatus {
  error?: string;
  available: boolean;
  incomplete: boolean;
  dropped: number;
}
export const diagnosticStatus = () => nativeCall<DiagnosticStatus>("diagnostic_status");
export const diagnosticExport = () => nativeCall<boolean>("diagnostic_export");
export const diagnosticClear = () => nativeCall<void>("diagnostic_clear");

export const diagnosticTail = () => nativeCall<unknown>("diagnostic_tail");
export const saveSupportReport = (body: string) => nativeCall<boolean>("support_save", { body });
export const supportHost = () => nativeCall<unknown>("support_host");
export const sendSupportTicket = (body: string) => nativeCall<void>("support_send", { body });

/** Explicit public directory discovery; RSS acquisition remains a separate user action. */
export const browsePodcastDirectory = (country: string, term: string, refresh = false) =>
  nativeCall<unknown>("podcast_directory", { country, term, refresh });

/** Complete Aède documents remain native; only a bounded preview and opaque consent ticket reach the UI. */
export const exportLibraryDocument = (
  source: SourceId,
  owner: import("../library/server").AccountSession,
  kind: string,
) => nativeCall<boolean>("library_document_export", { source, session: owner.nativeSession, kind });
export const previewLibraryDocument = (
  source: SourceId,
  owner: import("../library/server").AccountSession,
  kind: string,
) =>
  nativeCall<unknown>("library_document_preview", { source, session: owner.nativeSession, kind });
export const applyLibraryDocument = (
  source: SourceId,
  owner: import("../library/server").AccountSession,
  ticket: number,
) =>
  nativeCall<unknown>("library_document_apply", { source, session: owner.nativeSession, ticket });

/** Retire only this immutable native preview; no document bytes cross the bridge. */
export const cancelLibraryDocument = (
  source: SourceId,
  owner: import("../library/server").AccountSession,
  ticket: number,
) => nativeCall<void>("library_document_cancel", { source, session: owner.nativeSession, ticket });

/** Save a generated private report only for its captured native/Web account; no arbitrary path is accepted. */
export async function downloadArtistPdf(
  reference: string,
  bytes: Uint8Array,
  owner: import("../library/server").AccountSession,
) {
  if (
    bytes.byteLength > 32 * 1024 * 1024 ||
    new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-"
  )
    throw Error(t("Fiche PDF invalide ou trop volumineuse."));
  if (!(await getRuntimeInfo()).capabilities?.includes("artist_pdf_download_v1"))
    throw Error(t("Mettez à jour Phémios pour télécharger la fiche PDF de l’artiste."));
  if (!owner.nativeSession) throw Error(t("Session remplacée ou déconnectée. Reconnectez-vous."));
  return nativeCall<string>("artist_pdf_download", {
    reference,
    expectedSession: owner.nativeSession,
    bytes: Array.from(bytes),
  });
}

/** Retire only the exact script-related TV document created by this owner. */
export const closeTelevisionView = (viewId: string) =>
  nativeCall<void>("presentation_view_close", { viewId });

/** Native Mac window sharing; the caller owns cancellation and never supplies file paths. */
export const presentationApi: import("../presentation/controller").PresentationApi = {
  devices: (mode) =>
    mode === "airplay"
      ? nativeCall("airplay_receiver", {
          action: { kind: "discover" },
          source: requestSource,
          expectedSession: nativeSessions[requestSource],
        })
      : nativeCall("presentation_devices"),
  airplay: {
    prepare: (identity, endpoint) =>
      nativeCall("airplay_receiver", {
        action: { kind: "prepare", identity, endpoint },
        source: requestSource,
        expectedSession: nativeSessions[requestSource],
      }),
    pair: (ticket, pin) =>
      nativeCall("airplay_receiver", {
        action: { kind: "pair", ticket, pin },
        source: requestSource,
        expectedSession: nativeSessions[requestSource],
      }),
    cancel: (ticket) => nativeCall("airplay_receiver", { action: { kind: "cancel", ticket } }),
    forget: (ticket) =>
      nativeCall("airplay_receiver", {
        action: { kind: "forget", ticket },
        source: requestSource,
        expectedSession: nativeSessions[requestSource],
      }),
  },
  inspect: (device) => nativeCall("presentation_inspect", { device }),
  start: async (airplay, device, reply, content, viewId, airplayAac) => {
    if (content) {
      const capabilities = (await getRuntimeInfo()).capabilities ?? [];
      const required =
        content === "video" ? "macos_presentation_independent_v1" : "macos_presentation_modes_v1";
      if (!capabilities.includes(required))
        throw Error(
          t(
            capabilities.includes("macos_presentation_modes_v1")
              ? "L’affichage TV indépendant nécessite macOS 14.2 ou ultérieur."
              : "Mettez à jour Phémios pour choisir le contenu AirPlay.",
          ),
        );
    }
    return nativeCall("presentation_start", {
      airplay,
      device: device ?? null,
      result: new Channel(reply),
      capture: {
        audioOnly: content === "audio",
        playbackOnly: content === "video",
        viewId: viewId ?? null,
        ...(airplay && airplayAac ? { airplayAac: true } : {}),
      },
    });
  },
  connect: (id, device, pin, replace = false, anchor) =>
    nativeCall("presentation_connect", {
      id,
      device: device ?? null,
      pin: pin ?? null,
      replace,
      anchor: anchor ?? null,
    }),
  status: (id) => nativeCall("presentation_status", { id }),
  stop: (id) => nativeCall("presentation_stop", { id }),
};

/** Bootstrap an isolated public-video page with a real desktop HTTP Referer. */
export const openMtvPlayer = () => nativeCall<string>("mtv_player_open");
export const closeMtvPlayer = (url: string) => nativeCall<void>("mtv_player_close", { url });
export const closeMtvWindow = (key: string) => nativeCall<void>("mtv_window_close", { key });
export const focusMtvWindow = (key: string) => nativeCall<void>("mtv_window_focus", { key });

/** Explicit public artist illustrations; native service credentials never cross this boundary. */
export async function artistReportPhotos(
  reference: string,
  owner: import("../library/server").AccountSession,
  wiki?: { language: string; title: string },
) {
  await requireArtistReportImages();
  if (!owner.nativeSession) throw Error(t("Connectez-vous à Aède."));
  return nativeCall<unknown>("artist_pdf_photos", {
    reference,
    expectedSession: owner.nativeSession,
    wikiLanguage: wiki?.language ?? null,
    wikiTitle: wiki?.title ?? null,
  });
}

/** Refuse mixed old-native/new-frontend exports visibly, instead of silently losing online pictures. */
async function requireArtistReportImages() {
  if (!(await getRuntimeInfo()).capabilities?.includes("artist_pdf_images_v2"))
    throw Object.assign(
      Error(
        t(
          "Redémarrez Phémios avec la version native à jour pour récupérer les photos et les pochettes du PDF.",
        ),
      ),
      { name: "ArtistReportImagesUnsupported" },
    );
}

/** Account-owned ListenBrainz operations; only a process ticket selects credentials and files. */
export const listenBrainzRequest = (
  source: SourceId,
  owner: import("../library/server").AccountSession,
  change: import("../library/listenbrainz").ListenBrainzChange,
) => nativeCall<unknown>("listenbrainz", { source, session: owner.nativeSession, change });

/** Only the current main-window account can own the private MCP player relay. */
export async function listenForLocalPlayer(
  session: string,
  callback: (
    request: import("../library/local-player-control").LocalPlayerRequest,
  ) => Promise<unknown>,
  source: SourceId = "local",
): Promise<(() => Promise<void>) | undefined> {
  const runtime = await getRuntimeInfo();
  if (!runtime.capabilities?.includes("local_player_control_v1")) return;
  if (source === "server" && !runtime.capabilities.includes("local_application_control_v1"))
    throw Error("Update Phémios to control its server account");
  type Event = {
    registration: number;
    ticket: number;
    request: import("../library/local-player-control").LocalPlayerRequest;
  };
  const channel = new Channel<Event>();
  channel.onmessage = (event) => {
    void (async () => {
      let result: unknown, error: string | undefined;
      try {
        result = await callback(event.request);
      } catch (failure) {
        error = String(failure).slice(0, 512);
      }
      await nativeCall<void>("local_control_reply", {
        registration: event.registration,
        ticket: event.ticket,
        result: error === undefined ? result : null,
        error: error ?? null,
      });
    })().catch(console.error);
  };
  const registration = await nativeCall<number>("local_control_listen", {
    session,
    source,
    channel,
  });
  return () => nativeCall<void>("local_control_unlisten", { registration });
}

/** App-only decoded-media routing; exact native leases protect source/account retirement. */
export interface MediaDspStatus {
  revision: number;
  ready: boolean;
  suspended: boolean;
  inputRate: number;
  outputRate: number;
  processedFrames: number;
  error: string;
}
export type MediaDspAction =
  | {
      kind: "prepare";
      device: string;
      policy: string;
      profile: string;
      capture?: import("../library/media-pcm").PcmCapture;
    }
  | { kind: "status"; revision: number }
  | { kind: "stop"; revision: number; capture_token?: string }
  | { kind: "frames"; packet: import("../library/media-pcm").PcmPacket }
  | { kind: "volume"; revision: number; value: number }
  | { kind: "profile"; revision: number; profile: string; policy: string };
export const mediaDspRequest = (
  source: SourceId,
  owner: import("../library/server").AccountSession,
  action: MediaDspAction,
) => nativeCall<MediaDspStatus>("media_audio", { source, session: owner.nativeSession, action });

/** Explicit public-media relay; its opaque URL is playback-only and must not be persisted. */
export const openMediaProxy = (
  source: SourceId,
  owner: import("../library/server").AccountSession,
  address: string,
) => nativeCall<string>("media_proxy_open", { source, session: owner.nativeSession, address });
export const closeMediaProxy = (url: string) => nativeCall<void>("media_proxy_close", { url });

/** Native DVD controls accept only selected opaque identities and finite menu commands. */
export const dvdRequest = (
  source: SourceId,
  owner: import("../library/server").AccountSession,
  action: import("../dvd/model").DvdAction,
) => nativeCall<unknown>("dvd", { source, session: owner.nativeSession, action });

/** Explicit bounded profiling of the exact observed paused PCM session. */
export const audioChainBenchmark = (
  source: SourceId,
  owner: import("../library/server").AccountSession,
  id: string,
  request: string,
  cancel = false,
) =>
  nativeCall<unknown>("audio_chain_benchmark", {
    source,
    session: owner.nativeSession,
    id,
    request,
    cancel,
  });

/** AI connection metadata with a write-only provider key. */
export interface AssistantDraft {
  mode: "local" | "cloud";
  endpoint: string;
  model: string;
  key?: string;
}
export interface AssistantConfiguration extends Omit<AssistantDraft, "key"> {
  hasKey: boolean;
}
export type AssistantTask =
  | { kind: "collection"; description: string }
  | { kind: "tags"; name: string; fields: Record<string, string[]> };

/** Read redacted device configuration or explicitly publish a change. */
export const assistantConfiguration = (draft?: AssistantDraft, remove = false) =>
  nativeCall<AssistantConfiguration | null>("assistant_config", { draft, remove });
/** Send a harmless model probe on explicit user action. */
export const testAssistant = (draft: AssistantDraft) =>
  nativeCall<void>("assistant_test", { draft });
/** Send only the selected task payload under the captured Aède session. */
export const suggestWithAssistant = (
  task: AssistantTask,
  source: SourceId,
  owner: import("../library/server").AccountSession,
) => nativeCall<string>("assistant_suggest", { task, source, session: owner.nativeSession });

/** Request one spoken-text preview. A live queue preview carries a captured login ticket. */
export const generateDjPreview = (
  preview: import("../dj/settings").DjBrief,
  context: import("../dj/settings").DjPreviewContext,
  queue?: { source: SourceId; session: string },
) => nativeCall<string>("assistant_dj_preview", { preview, context, queue });
