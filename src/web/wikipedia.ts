import { publicJson } from "./public-http";
import { wikipediaArticle, type WikipediaArticle } from "../encyclopedia/wikipedia";
import { parseResourceLinks, type ResourceLink } from "../encyclopedia/resource-links";
const cache = new Map<string, WikipediaArticle>();
const key = (language: string, title: string) => JSON.stringify([language, title]);
export const cachedWebBiography = (language: string, title: string) =>
  cache.get(key(language, title)) ?? null;
async function query(language: string, params: Record<string, string>, signal: AbortSignal) {
  if (!["fr", "en"].includes(language)) throw new Error("Langue Wikipédia invalide.");
  const search = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    origin: "*",
    ...params,
  });
  const raw = await publicJson(`https://${language}.wikipedia.org/w/api.php?${search}`, signal);
  if (raw.error) throw new Error("Wikipédia est indisponible.");
  return raw as {
    query?: {
      pages?: {
        pageid: number;
        ns: number;
        title: string;
        extract: string;
        revisions: { revid: number }[];
        langlinks?: { title: string }[];
      }[];
      search?: { pageid: number; title: string }[];
    };
    parse?: { text: string };
  };
}
async function read(language: string, params: Record<string, string>, signal: AbortSignal) {
  const raw = await query(
    language,
    {
      prop: "extracts|revisions",
      rvprop: "ids",
      explaintext: "1",
      exsectionformat: "wiki",
      redirects: "1",
      ...params,
    },
    signal,
  );
  const page = raw.query?.pages?.[0];
  if (!page || page.ns !== 0) throw new Error("Article Wikipédia introuvable.");
  const article = wikipediaArticle({
    language,
    pageId: page.pageid,
    revision: page.revisions?.[0]?.revid,
    title: page.title,
    text: page.extract,
    retrievedAt: Date.now(),
  });
  // The HTML is parsed in an inert document only to recover labels/URLs. It is never rendered.
  const links: ResourceLink[] = [];
  try {
    const full = await query(
      language,
      { action: "parse", oldid: String(article.revision), prop: "text", disableeditsection: "1" },
      signal,
    );
    const doc = new DOMParser().parseFromString(full.parse?.text ?? "", "text/html");
    const seen = new Set<string>();
    let externalLevel = 0;
    for (const anchor of doc.querySelectorAll("h2,h3,h4,h5,h6,a.external[href]")) {
      if (/^H[2-6]$/.test(anchor.tagName)) {
        const level = Number(anchor.tagName.slice(1));
        if (
          anchor.id === "Liens_externes" ||
          anchor.id === "External_links" ||
          anchor.querySelector("#Liens_externes,#External_links") ||
          ["liens externes", "external links"].includes(
            anchor.textContent?.trim().toLowerCase() ?? "",
          )
        )
          externalLevel = level;
        else if (level <= externalLevel) externalLevel = 0;
        continue;
      }
      if (!externalLevel) continue;
      const row = {
        label: anchor.textContent?.trim() ?? "",
        url: anchor.getAttribute("href") ?? "",
      };
      if (row.url.startsWith("//")) row.url = "https:" + row.url;
      const identity = JSON.stringify(row);
      if (!row.label || seen.has(identity)) continue;
      try {
        parseResourceLinks([row]);
      } catch {
        continue;
      }
      seen.add(identity);
      links.push(row);
      if (links.length === 256) break;
    }
  } catch (error) {
    if (signal.aborted)
      throw error; /* Plain text remains usable when optional link acquisition fails. */
  }
  const result = wikipediaArticle({
    ...article,
    ...(links.length ? { externalLinks: links } : {}),
  });
  cache.set(key(language, article.title), result);
  while (cache.size > 8) cache.delete(cache.keys().next().value!);
  return result;
}
/** Existing plaintext/provenance contracts, with same-revision optional resource links. */
export async function webWikipedia(
  command: string,
  args: Record<string, unknown>,
  signal: AbortSignal,
): Promise<unknown> {
  const language = String(args.language);
  if (command === "encyclopedia_search") {
    const raw = await query(
      language,
      {
        list: "search",
        srnamespace: "0",
        srlimit: "20",
        srsearch: String(args.query).slice(0, 512),
      },
      signal,
    );
    return {
      language,
      rows: (raw.query?.search ?? []).map((row) => ({ pageId: row.pageid, title: row.title })),
    };
  }
  if (command === "encyclopedia_title")
    return read(language, { titles: String(args.title).slice(0, 2048) }, signal);
  const pageId = Number(args.pageId);
  if (!Number.isSafeInteger(pageId) || pageId <= 0) throw new Error("Article invalide.");
  if (command === "encyclopedia_translate") {
    const target = String(args.target);
    if (!["fr", "en"].includes(target)) throw new Error("Langue Wikipédia invalide.");
    const raw = await query(
      language,
      { prop: "langlinks", pageids: String(pageId), lllang: target, lllimit: "1" },
      signal,
    );
    const title = raw.query?.pages?.[0]?.langlinks?.[0]?.title;
    if (!title) return null;
    return read(target, { titles: title }, signal);
  }
  return read(language, { pageids: String(pageId) }, signal);
}
