import { parseCatalogueDemand, type CatalogueDemand } from "../library/server";
import { t } from "../i18n";
import { apiUrl, boundedBody, sameOriginServer } from "./http";
import type { AccountSession } from "../library/server";
/** A single named browser login; replacing it retires every captured request before publishing another owner. */
export class WebSession {
  private generation = 0;
  private token = "";
  private account: AccountSession | undefined;
  private pending = new Set<AbortController>();
  constructor(
    private readonly origin: string,
    private readonly retired: () => void,
  ) {}
  current() {
    return this.account;
  }
  async logout() {
    const account = this.account,
      token = this.token;
    this.generation++;
    this.account = undefined;
    this.token = "";
    this.retired();
    for (const controller of this.pending) controller.abort();
    this.pending.clear();
    if (account && token) {
      try {
        await fetch(apiUrl(account.server, "/api/auth/v1/session", {}), {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
          credentials: "omit",
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(2000),
        });
      } catch {
        /* Local logout is immediate even if the old authority is unavailable. */
      }
    }
  }
  async login(server: string, username: string, password: string) {
    server = sameOriginServer(server, this.origin);
    const retiring = this.logout();
    const generation = this.generation;
    await retiring;
    if (generation !== this.generation) throw new Error("Connexion annulée.");
    const controller = new AbortController();
    this.pending.add(controller);
    let raw;
    try {
      const response = await fetch(apiUrl(server, "/api/auth/v1/session", {}), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      });
      if (!response.ok) throw new Error("Connexion Aède refusée ou serveur indisponible.");
      raw = JSON.parse(new TextDecoder().decode(await boundedBody(response, 65536)));
    } finally {
      this.pending.delete(controller);
    }
    if (generation !== this.generation) {
      // A response may arrive despite abort; retire its token without touching a successor login.
      if (/^[0-9a-f]{64}$/i.test(raw?.token)) {
        try {
          await fetch(apiUrl(server, "/api/auth/v1/session", {}), {
            method: "DELETE",
            headers: { Authorization: `Bearer ${raw.token}` },
            credentials: "omit",
            redirect: "error",
            cache: "no-store",
            signal: AbortSignal.timeout(2000),
          });
        } catch {
          /* The abandoned token is never retained locally. */
        }
      }
      throw new Error("Connexion annulée.");
    }
    if (
      !raw ||
      !/^[0-9a-f]{64}$/i.test(raw.token) ||
      typeof raw.account?.id !== "string" ||
      typeof raw.account?.username !== "string" ||
      !["admin", "user", "auditor"].includes(raw.account?.role)
    )
      throw new Error("Session Aède invalide.");
    this.token = raw.token;
    this.account = { server, nativeSession: String(generation), account: raw.account };
    if (raw.account.parental_enabled === true) {
      await this.logout();
      throw new Error("Ce compte supervisé nécessite l’application desktop pour la lecture.");
    }
    return this.account;
  }
  async request(
    path: string,
    query: Record<string, string> = {},
    method = "GET",
    body: unknown = null,
    media = false,
    signal?: AbortSignal,
  ): Promise<unknown> {
    const account = this.account,
      token = this.token,
      generation = this.generation;
    if (!account || !token) throw new Error("Connectez-vous à Aède.");
    const controller = new AbortController();
    this.pending.add(controller);
    const combined = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(media ? 60000 : 15000),
      ...(signal ? [signal] : []),
    ]);
    try {
      const send = () =>
        fetch(apiUrl(account.server, path, query), {
          method,
          headers: {
            Authorization: `Bearer ${token}`,
            ...(body === null ? {} : { "Content-Type": "application/json" }),
          },
          ...(body === null ? {} : { body: JSON.stringify(body) }),
          credentials: "omit",
          redirect: "error",
          cache: "no-store",
          ...(method === "POST" && path === "/api/me/v1/external-listening"
            ? { keepalive: true }
            : {}),
          signal: combined,
        });
      let response = await send();
      // Follow the native client's bounded retry for busy, read-only catalogue requests.
      for (let wait = 150; ; wait *= 2) {
        combined.throwIfAborted();
        if (response.ok) break;
        const folderRead =
          method === "GET" && ["/api/me/v1/folders", "/api/me/v1/folders/content"].includes(path);
        const folderDenied = folderRead && response.status === 403;
        // Cover art shares the bounded read retry. Audio and downloads retain their timing.
        const artwork = media && path === "/api/v1/artwork" && method === "GET";
        const read =
          method === "GET" ||
          (method === "POST" && path === "/api/v1/presentation/biography-links");
        const mayRetry = read && (!media || artwork) && [409, 429, 503].includes(response.status);
        const noteConflict =
          response.status === 409 && method === "PUT" && path === "/api/me/v1/radio-note";
        if (folderDenied || mayRetry || noteConflict) {
          let code: unknown;
          try {
            const bytes = await boundedBody(response, 16 * 1024);
            code = JSON.parse(new TextDecoder().decode(bytes))?.error?.code;
          } catch {
            /* Unknown errors keep the generic status. */
          }
          combined.throwIfAborted();
          if (noteConflict && code === "radio_note_changed")
            throw new Error(t("La note a changé. Actualisez-la avant de réessayer."));
          if (folderDenied && code === "library_folder_denied")
            throw new Error(
              t("Accès au dossier ou au fichier refusé. Vérifiez ses droits d’accès."),
            );
          if (folderRead && response.status === 409 && code === "library_folders")
            throw new Error(
              path === "/api/me/v1/folders/content"
                ? t("Le fichier a changé. Actualisez le dossier.")
                : t("Le dossier a changé ; actualisez la vue."),
            );
          if (
            mayRetry &&
            ((artwork && code === "artwork_busy") ||
              [
                "inspection_busy",
                "store_busy",
                "personal_busy",
                "catalog_reloading",
                "catalog_changed",
              ].includes(String(code)))
          ) {
            if (wait > 2400)
              throw new Error(
                t("Aède prépare d’autres demandes. Patientez un instant puis réessayez."),
              );
            await new Promise<void>((resolve) => setTimeout(resolve, wait + Math.random() * 100));
            combined.throwIfAborted();
            if (generation !== this.generation || account !== this.account)
              throw new Error("Session remplacée ou déconnectée.");
            response = await send();
            continue;
          }
        }
        throw new Error(`Aède : requête refusée (${response.status}).`);
      }
      const bytes = await boundedBody(response, media ? 64 * 1024 * 1024 : 16 * 1024 * 1024);
      combined.throwIfAborted();
      if (generation !== this.generation || account !== this.account)
        throw new Error("Session remplacée ou déconnectée.");
      if (media) return bytes.buffer;
      const value = bytes.length ? JSON.parse(new TextDecoder().decode(bytes)) : null;
      if (
        (path === "/api/me/v1/parental" && value?.policy?.enabled === true) ||
        (path === "/api/auth/v1/session" && value?.parental_enabled === true)
      ) {
        this.retired();
        throw new Error("Ce compte supervisé nécessite l’application desktop pour la lecture.");
      }
      return value;
    } finally {
      this.pending.delete(controller);
    }
  }
  async snapshot() {
    const owner = this.account;
    if (!owner) throw new Error("Connectez-vous à Aède.");
    let stamp: { scannedAt: number; revision: string | undefined } | undefined,
      bytes = 0;
    let catalogueOnDemand: CatalogueDemand | undefined;
    const pages = async (path: string, allowDeferredTracks = false) => {
      const rows: unknown[] = [];
      let total: number | undefined;
      do {
        const limit = path === "/api/v1/presentation/artists" && !rows.length ? 1 : 200;
        const page = (await this.request(path, {
          offset: String(rows.length),
          limit: String(limit),
        })) as {
          total: number;
          scanned_at: number;
          offset: number;
          items: unknown[];
          tracks_on_demand?: boolean;
          catalog_revision?: string;
          catalogue_on_demand?: unknown;
        };
        const deferred = allowDeferredTracks && !rows.length && page.tracks_on_demand === true;
        const demand =
          path === "/api/v1/presentation/artists" &&
          !rows.length &&
          page.catalogue_on_demand !== undefined
            ? parseCatalogueDemand(page.catalogue_on_demand)
            : undefined;
        if (!deferred && !demand) bytes += JSON.stringify(page).length;
        if (
          owner !== this.account ||
          bytes > 16 * 1024 * 1024 ||
          !Number.isSafeInteger(page.total) ||
          page.total < 0 ||
          page.total > (deferred || demand ? 1000000 : 100000) ||
          !Number.isSafeInteger(page.scanned_at) ||
          (page.catalog_revision !== undefined &&
            (typeof page.catalog_revision !== "string" ||
              !/^\d{1,20}$/.test(page.catalog_revision))) ||
          (stamp !== undefined &&
            (stamp.scannedAt !== page.scanned_at || stamp.revision !== page.catalog_revision)) ||
          (total !== undefined && total !== page.total) ||
          (demand &&
            (demand.artists !== page.total || demand.revision !== page.catalog_revision)) ||
          page.offset !== rows.length ||
          !Array.isArray(page.items) ||
          page.items.length !== Math.min(limit, page.total - rows.length)
        )
          throw new Error(
            "Le catalogue a changé ou dépasse la limite Web. Relancez la synchronisation.",
          );
        stamp = { scannedAt: page.scanned_at, revision: page.catalog_revision };
        if (demand) catalogueOnDemand = demand;
        if (deferred || demand) return;
        total = page.total;
        rows.push(...page.items);
      } while (rows.length < total);
      return rows;
    };
    const artists = await pages("/api/v1/presentation/artists");
    if (catalogueOnDemand)
      return {
        server: owner.server,
        accountId: owner.account.id,
        scannedAt: stamp?.scannedAt,
        artists: [],
        albums: [],
        tracksOnDemand: true,
        catalogueOnDemand,
      };
    const albums = await pages("/api/v1/presentation/albums"),
      tracks = await pages("/api/v1/presentation/tracks", true);
    return {
      server: owner.server,
      accountId: owner.account.id,
      scannedAt: stamp?.scannedAt,
      artists,
      albums,
      ...(tracks === undefined ? { tracksOnDemand: true } : { tracks }),
    };
  }
  async original(reference: string, signal: AbortSignal, omitHidden = false) {
    const owner = this.account;
    signal.throwIfAborted();
    const plan = (await this.request(
      "/api/me/v1/exports/plan",
      {},
      "POST",
      {
        references: [reference],
        format: "original",
        ...(omitHidden ? { omit_hidden: true } : {}),
      },
      false,
      signal,
    )) as { items: { reference: string; stamp: string; bytes: number; components?: string[] }[] };
    signal.throwIfAborted();
    if (!owner || owner !== this.account) throw new Error("Session remplacée ou déconnectée.");
    const row = plan.items?.find((row) => row.reference === reference);
    if (!row && omitHidden)
      throw Error(t("La sélection de copie a changé ; préparez un nouvel aperçu."));
    if (
      !row ||
      typeof row.stamp !== "string" ||
      !Number.isSafeInteger(row.bytes) ||
      row.bytes < 0 ||
      row.bytes > 64 * 1024 * 1024
    )
      throw new Error("Ce fichier dépasse la limite de lecture Web (64 Mio).");
    const bytes = (await this.request(
      "/api/me/v1/exports/original",
      { ref: reference, stamp: row.stamp, ...(omitHidden ? { omit_hidden: "true" } : {}) },
      "GET",
      null,
      true,
      signal,
    )) as ArrayBuffer;
    signal.throwIfAborted();
    if (owner !== this.account) throw new Error("Session remplacée ou déconnectée.");
    if (bytes.byteLength !== row.bytes) throw new Error("Fichier audio incomplet.");
    return { bytes, components: row.components };
  }
  async media(reference: string, signal: AbortSignal) {
    const { bytes } = await this.original(reference, signal);
    const url = URL.createObjectURL(new Blob([bytes]));
    return { url, release: () => URL.revokeObjectURL(url) };
  }
}
