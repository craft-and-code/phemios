import { parsePodcastResume } from "../podcasts/resume";
import { parsePodcastAccountState, type PodcastAccountState } from "../podcasts/account-store";
import { validatedPodcast, podcastUrl } from "../podcasts/feed";
import { parseAccountArticles } from "../encyclopedia/account-saved";
import { wikipediaArticle, type WikipediaArticle } from "../encyclopedia/wikipedia";
import type { AccountSession } from "../library/server";
export interface WebPrivateData {
  podcasts: PodcastAccountState;
  articles: WikipediaArticle[];
}
export const emptyWebPrivateData = (): WebPrivateData => ({
  podcasts: { feeds: [], episodes: [] },
  articles: [],
});
/** Stable data namespace excludes ephemeral credentials and keeps every server/account separate. */
export const webPrivateKey = (owner: AccountSession) =>
  JSON.stringify([owner.server, owner.account.id]);
function validate(value: WebPrivateData): WebPrivateData {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Données privées du navigateur illisibles.");
  return {
    podcasts: parsePodcastAccountState(value.podcasts),
    articles: parseAccountArticles({ version: 1, articles: value.articles }),
  };
}
/** Narrow shared browser mutation policy. Existing validators bound untrusted provider/storage data. */
export function mutateWebPrivateData(
  raw: WebPrivateData,
  command: string,
  action: string,
  payload: unknown,
): WebPrivateData {
  const data = validate(raw);
  if (command === "podcast_update") {
    if (action === "position") {
      const value = parsePodcastResume(payload);
      data.podcasts.positions = [
        ...(data.podcasts.positions ?? []).filter(
          (row) =>
            row.podcast.url !== value.podcast.url ||
            row.podcast.episodes[0]!.id !== value.podcast.episodes[0]!.id,
        ),
        value,
      ].slice(-128);
    } else if (action === "save") {
      const feed = validatedPodcast(payload);
      data.podcasts.feeds = [...data.podcasts.feeds.filter((row) => row.url !== feed.url), feed];
    } else if (action === "remove") {
      const url = podcastUrl(String(payload));
      data.podcasts.feeds = data.podcasts.feeds.filter((row) => row.url !== url);
      data.podcasts.episodes = data.podcasts.episodes.filter((row) => row.feed !== url);
    } else if (action === "mark") {
      const row = payload as { feed: string; id: string };
      const feed = podcastUrl(row.feed);
      data.podcasts.episodes = [
        ...data.podcasts.episodes.filter((held) => held.feed !== feed || held.id !== row.id),
        { feed, id: row.id },
      ].slice(-4096);
    } else throw new Error("Action podcast invalide.");
  } else if (command === "article_update") {
    if (action === "save") {
      const article = wikipediaArticle(payload);
      data.articles = [
        ...data.articles.filter(
          (row) => row.pageId !== article.pageId || row.language !== article.language,
        ),
        article,
      ];
    } else if (action === "remove") {
      const identity = payload as { language: string; pageId: number };
      if (
        !identity ||
        !["en", "fr"].includes(identity.language) ||
        !Number.isSafeInteger(identity.pageId) ||
        identity.pageId <= 0
      )
        throw new Error("Article invalide.");
      data.articles = data.articles.filter(
        (row) => row.pageId !== identity.pageId || row.language !== identity.language,
      );
    } else throw new Error("Action article invalide.");
  } else throw new Error("Action privée invalide.");
  return validate(data);
}
let database: Promise<IDBDatabase> | undefined;
function open() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("phemios-web-private-v1", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("accounts");
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        database = undefined;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(new Error("Stockage privé du navigateur inaccessible."));
    request.onblocked = () =>
      reject(new Error("Fermez les autres onglets pour ouvrir le stockage privé."));
  }).catch((failure) => {
    database = undefined;
    throw failure;
  });
  return database;
}
/** IndexedDB serializes updates across tabs. Retiring an exact login aborts its active transaction. */
export async function webPrivateTransaction(
  key: string,
  signal: AbortSignal,
  update?: (held: WebPrivateData) => WebPrivateData,
): Promise<WebPrivateData> {
  const db = await open();
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("accounts", update ? "readwrite" : "readonly"),
      store = tx.objectStore("accounts"),
      request = store.get(key);
    let result: WebPrivateData, failure: unknown;
    const abort = () => {
      try {
        tx.abort();
      } catch {
        /* Completion checks the signal even if the transaction just committed. */
      }
    };
    signal.addEventListener("abort", abort, { once: true });
    request.onsuccess = () => {
      try {
        signal.throwIfAborted();
        result = validate(request.result === undefined ? emptyWebPrivateData() : request.result);
        if (update) {
          result = update(result);
          store.put(result, key);
        }
      } catch (error) {
        failure = error;
        tx.abort();
      }
    };
    const done = () => signal.removeEventListener("abort", abort);
    tx.oncomplete = () => {
      done();
      if (signal.aborted) reject(new Error("Session remplacée."));
      else resolve(result);
    };
    tx.onabort = tx.onerror = () => {
      done();
      reject(failure ?? new Error("Stockage privé indisponible ou action annulée."));
    };
  });
}
