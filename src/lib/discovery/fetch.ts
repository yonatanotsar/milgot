// Polite page fetching: identifies itself, honours robots.txt, times out, and converts HTML to plain text.

const UA = "MilgotAssistant/0.1 (personal scholarship discovery; respects robots.txt)";

const robotsCache = new Map<string, { disallow: string[]; at: number }>();

async function robotsAllows(url: URL): Promise<boolean> {
  const key = url.origin;
  let entry = robotsCache.get(key);
  if (!entry || Date.now() - entry.at > 6 * 3600_000) {
    const disallow: string[] = [];
    try {
      const res = await fetch(`${url.origin}/robots.txt`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        let applies = false;
        for (const line of (await res.text()).split(/\r?\n/)) {
          const [k, ...rest] = line.split(":");
          const v = rest.join(":").trim();
          if (/^user-agent$/i.test(k.trim())) applies = v === "*" || /milgot/i.test(v);
          else if (applies && /^disallow$/i.test(k.trim()) && v) disallow.push(v);
        }
      }
    } catch {
      // robots.txt unreachable: proceed (standard crawler behaviour)
    }
    entry = { disallow, at: Date.now() };
    robotsCache.set(key, entry);
  }
  return !entry.disallow.some((d) => url.pathname.startsWith(d));
}

export interface FetchedPage {
  url: string;
  title: string;
  text: string;
  html: string;
}

export async function fetchPage(rawUrl: string): Promise<FetchedPage> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("כתובת לא תקינה");
  }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("נתמכות רק כתובות http/https");
  if (!(await robotsAllows(url))) throw new Error("האתר אינו מתיר גישה אוטומטית לעמוד זה (robots.txt)");
  const res = await fetch(url, {
    headers: { "User-Agent": UA, "Accept-Language": "he,en;q=0.8" },
    redirect: "follow",
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`האתר החזיר שגיאה ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  if (!/text\/html|text\/plain|application\/xhtml/.test(type)) throw new Error(`סוג תוכן לא נתמך: ${type}`);
  const html = (await res.text()).slice(0, 2_000_000);
  return { url: res.url || url.toString(), title: extractTitle(html), text: htmlToText(html), html };
}

export function extractTitle(html: string): string {
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1];
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  return decodeEntities((h1 ?? t ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|nav|footer|header)[^>]*>[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, 60_000);
}

function decodeEntities(s: string) {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

// ---------- Links on list pages ----------

const SCHOLARSHIP_WORD = /מלג|מענק|scholarship|grant|fellowship|bursar/i;
const SKIP_EXT = /\.(pdf|docx?|xlsx?|zip|jpe?g|png|gif|mp4|mp3)(\?|$)/i;
/** Category, tag and forum pages list many scholarships and are not a scholarship themselves. */
const LIST_PATH = /\/(groups?|categor(y|ies)|tags?|forum)\b|[?&](cat|category|tag)=/i;

export interface PageLink {
  url: string;
  text: string;
}

function sameUrl(a: URL, b: URL): boolean {
  const norm = (u: URL) => decodeURI(u.origin + u.pathname).replace(/\/$/, "").toLowerCase() + u.search;
  try {
    return norm(a) === norm(b);
  } catch {
    return a.href === b.href;
  }
}

/** Links on a page whose text or address mentions a scholarship (used to follow list / directory pages). */
export function scholarshipLinks(html: string, baseUrl: string): PageLink[] {
  const out = new Map<string, PageLink>();
  const base = new URL(baseUrl);
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u: URL;
    try {
      u = new URL(decodeEntities(m[1]), base);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(u.protocol) || SKIP_EXT.test(u.pathname) || LIST_PATH.test(u.pathname + u.search)) continue;
    u.hash = "";
    const text = decodeEntities(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    if (sameUrl(u, base) || !(SCHOLARSHIP_WORD.test(text) || SCHOLARSHIP_WORD.test(decodeURIComponent(u.pathname)))) continue;
    if (text.length > 200 || /^(מלגות|scholarships)$/i.test(text)) continue; // menus / generic section links
    if (!out.has(u.href)) out.set(u.href, { url: u.href, text });
  }
  return [...out.values()];
}

// ---------- RSS / Atom feeds (e.g. Google Alerts) ----------

/** Google Alerts and similar wrap results as google.com/url?url=REAL — unwrap them. */
export function unwrapRedirect(href: string): string {
  try {
    const u = new URL(href);
    if (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname === "/url") return u.searchParams.get("url") ?? u.searchParams.get("q") ?? href;
  } catch {}
  return href;
}

export async function fetchFeed(rawUrl: string): Promise<PageLink[]> {
  const url = new URL(rawUrl);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("נתמכות רק כתובות http/https");
  const res = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`הפיד החזיר שגיאה ${res.status}`);
  return parseFeed((await res.text()).slice(0, 2_000_000));
}

export function parseFeed(xml: string): PageLink[] {
  // A sitemap (<urlset>) lists every page of a site: each <loc> is a link.
  if (/<urlset\b/i.test(xml)) {
    return [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\s\]]+)/gi)].map((m) => ({ url: decodeEntities(m[1].trim()), text: "" }));
  }
  if (!/<(rss|feed|rdf)/i.test(xml)) throw new Error("הכתובת אינה פיד RSS/Atom או מפת אתר");
  const items: PageLink[] = [];
  for (const m of xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)) {
    const block = m[0];
    const link =
      /<link[^>]*href\s*=\s*["']([^"']+)["']/i.exec(block)?.[1] ??
      /<link[^>]*>\s*(?:<!\[CDATA\[)?\s*([^<\s\]]+)/i.exec(block)?.[1];
    if (!link) continue;
    const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? "";
    items.push({
      url: unwrapRedirect(decodeEntities(link.trim())),
      text: decodeEntities(title.replace(/<!\[CDATA\[|\]\]>/g, "")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
    });
  }
  return items;
}
