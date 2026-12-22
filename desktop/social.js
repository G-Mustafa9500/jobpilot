"use strict";
// Hiring posts from social sites (X, Facebook groups, Reddit, Hacker News).
// Everything here is pure text work, so it can be tested without a browser. The page scripts at the
// bottom run inside the user's own logged-in window and only READ what is on screen.

const GENERIC = new Set([
  "developer", "engineer", "senior", "junior", "jr", "sr", "lead", "remote", "job", "jobs", "the", "and", "for", "with", "a", "an", "of", "in",
]);

// Words a hiring post usually contains / words that mean the author is the one looking for work.
const HIRING_RE = /\b(hiring|we'?re looking|we are looking|looking for (a|an|our)|vacanc(y|ies)|open (role|position|roles|positions)|job opening|join (our|the) team|recruiting|send (your )?(cv|resume)|apply (now|here|at|via|to))\b/i;
const SEEKER_RE = /(\[for hire\]|open to work|#opentowork|hire me\b|available for (hire|work|freelance)|looking for (a )?(job|work|opportunit)|my (cv|resume|portfolio)|seeking (work|freelance)|(^|\n)\s*(hi( there)?|hello)[,!]?\s+i['’]?m\b|(^|\n)\s*i['’]?m an? )/i;

// Posts that live on these hosts are the post itself, not a place to apply.
const POST_HOSTS = /(^|\.)(x\.com|twitter\.com|t\.co|facebook\.com|fb\.com|fb\.me|fbcdn\.net|reddit\.com|redd\.it|news\.ycombinator\.com|ycombinator\.com|pic\.twitter\.com)$/i;

const URL_RE = /https?:\/\/[^\s<>"')\]]+/gi;

function tokens(query) {
  return String(query || "").toLowerCase().split(/[^a-z0-9+#.]+/).filter((t) => t.length >= 2 && !GENERIC.has(t));
}

// Does the post talk about what the person searched for? "react developer" needs "react"; "full stack" needs both words.
function matchesQuery(text, query) {
  const lower = String(text || "").toLowerCase();
  const t = tokens(query);
  if (!t.length) return true;
  if (t.every((x) => lower.includes(x))) return true;
  return lower.replace(/[\s-]+/g, "").includes(t.join(""));
}

function isHiringPost(text) {
  const s = String(text || "");
  return HIRING_RE.test(s) && !SEEKER_RE.test(s);
}

function hostOf(url) {
  try { return new URL(url).hostname; } catch { return ""; }
}

function isPostUrl(url) {
  return POST_HOSTS.test(hostOf(url));
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<p>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&#x2F;/g, "/").replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function hrefsIn(html) {
  const out = [];
  const re = /href="([^"]+)"/gi;
  let m;
  while ((m = re.exec(String(html || "")))) out.push(m[1].replace(/&amp;/g, "&").replace(/&#x2F;/g, "/"));
  return out;
}

// The first link that is not the social site itself: that is where the person actually applies.
function firstExternalLink(links, text) {
  const all = [...(links || []), ...(String(text || "").match(URL_RE) || [])];
  for (const l of all) {
    let u;
    try { u = new URL(l); } catch { continue; }
    if (u.protocol !== "https:" && u.protocol !== "http:") continue;
    if (u.hostname === "t.co") return u.href; // X wraps every link; the window follows it
    if (u.hostname === "l.facebook.com") {
      const real = u.searchParams.get("u");
      if (real && /^https?:\/\//i.test(real) && !isPostUrl(real)) return real;
      continue;
    }
    if (!isPostUrl(u.href)) return u.href;
  }
  return "";
}

// One raw post -> the same job shape the site scrapers return, or null when it is not a usable hiring post.
function postToJob({ text, author, permalink, links, trustHiring }) {
  const clean = String(text || "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (clean.length < 100 || clean.length > 19000) return null; // the server needs at least 100 characters to judge fit
  if (!trustHiring && !isHiringPost(clean)) return null;
  if (SEEKER_RE.test(clean)) return null;
  const ext = firstExternalLink(links, clean);
  const url = String(ext || permalink || "").slice(0, 500);
  if (!/^https?:\/\//i.test(url)) return null;
  const first = clean.split("\n").map((s) => s.trim()).find((s) => s.length >= 8) || "";
  const title = first.replace(URL_RE, "").replace(/\s+/g, " ").trim().slice(0, 110) || "Hiring post";
  return { title, company: String(author || "").replace(/\s+/g, " ").trim().slice(0, 80), location: "", url, text: clean, post: !ext };
}

// Hacker News "Who is hiring?" top-level comments look like: Company | Role | Location | Remote | link
function hnToJob(hit) {
  const html = hit.comment_text || "";
  const text = stripHtml(html);
  const firstLine = text.split("\n")[0] || "";
  // "Location: ..." is how people who WANT work introduce themselves; closed posts are no longer open.
  if (/^(location|willing to relocate|remote)\s*:/i.test(firstLine) || /applications? (are )?closed|position (is )?filled/i.test(firstLine)) return null;
  const parts = firstLine.split("|").map((s) => s.trim()).filter(Boolean);
  const job = postToJob({
    text, author: parts.length > 1 ? parts[0] : hit.author,
    permalink: `https://news.ycombinator.com/item?id=${encodeURIComponent(hit.objectID)}`,
    links: hrefsIn(html), trustHiring: true,
  });
  if (!job) return null;
  if (parts.length > 1) job.title = parts.slice(1, 3).join(" · ").slice(0, 110);
  return job;
}

// ── Page scripts (run inside the user's own window; they only read) ─────────────────────────

function xExtract() {
  return (async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 24 && !document.querySelector('article[data-testid="tweet"]'); i++) await sleep(500);
    const seen = new Map();
    for (let round = 0; round < 6; round++) {
      for (const a of document.querySelectorAll('article[data-testid="tweet"]')) {
        const t = a.querySelector('[data-testid="tweetText"]');
        const link = a.querySelector('a[href*="/status/"] time')?.closest("a");
        const permalink = link ? link.href : "";
        if (!t || !permalink || seen.has(permalink)) continue;
        const who = (a.querySelector('[data-testid="User-Name"]')?.innerText || "").split("\n").map((s) => s.trim()).filter(Boolean);
        seen.set(permalink, {
          text: t.innerText, author: who[0] || "", permalink,
          links: Array.from(t.querySelectorAll("a[href]")).map((x) => x.href),
        });
      }
      window.scrollBy(0, 1800);
      await sleep(900);
    }
    return Array.from(seen.values()).slice(0, 40);
  })();
}

function fbExtract() {
  return (async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    for (let i = 0; i < 24 && !document.querySelector('[role="article"]'); i++) await sleep(500);
    const out = new Map();
    for (let round = 0; round < 7; round++) {
      // Facebook shortens long posts behind "See more": open them so the whole post can be read.
      for (const b of document.querySelectorAll('div[role="button"]')) {
        if (/^see more$/i.test((b.innerText || "").trim())) { try { b.click(); } catch { /* ignore */ } }
      }
      await sleep(400);
      for (const a of document.querySelectorAll('[role="article"]')) {
        if (a.parentElement && a.parentElement.closest('[role="article"]')) continue; // a comment, not the post
        const link = Array.from(a.querySelectorAll("a[href]")).find((x) => /\/(posts|permalink)\/|story_fbid|\/groups\/[^/]+\/posts\//.test(x.href));
        const permalink = link ? link.href.split("?")[0] : "";
        // The post's own text only: comments are nested articles, so cut their text out.
        let own = a.innerText || "";
        for (const c of a.querySelectorAll('[role="article"]')) own = own.replace(c.innerText || "\u0000", "");
        const text = own.split("\n").filter((l) => !/^(like|comment|share|reply|see more|write a comment…?)$/i.test(l.trim())).join("\n");
        const key = permalink || text.slice(0, 80);
        if (!text || out.has(key)) continue;
        const author = (a.querySelector("h2, h3, strong")?.innerText || "").split("\n")[0];
        out.set(key, { text, author, permalink, links: Array.from(a.querySelectorAll("a[href]")).map((x) => x.href) });
      }
      window.scrollBy(0, 2200);
      await sleep(1100);
    }
    return Array.from(out.values()).slice(0, 60);
  })();
}

function redditExtract() {
  return (async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    // Reddit builds its pages out of web components, so look inside shadow roots too.
    const deep = (root, out) => {
      for (const el of root.querySelectorAll("*")) {
        if (el.matches && el.matches('a[href*="/comments/"]')) out.push(el);
        if (el.shadowRoot) deep(el.shadowRoot, out);
      }
      return out;
    };
    const read = () => {
      const seen = new Map();
      for (const a of deep(document, [])) {
        const title = (a.innerText || a.getAttribute("aria-label") || "").split("\n")[0].trim();
        const url = a.href.split("?")[0];
        if (!title || title.length < 8 || seen.has(url)) continue;
        seen.set(url, { title, url, sub: (url.match(/\/r\/([^/]+)\/comments\//) || [])[1] || "" });
      }
      return Array.from(seen.values());
    };
    for (let i = 0; i < 24 && read().length === 0; i++) await sleep(500);
    return read().slice(0, 40);
  })();
}

const script = (fn) => `(${fn.toString()})()`;

module.exports = {
  matchesQuery, isHiringPost, isPostUrl, postToJob, hnToJob, stripHtml, hrefsIn, firstExternalLink, tokens, hostOf,
  X_SCRIPT: script(xExtract), FB_SCRIPT: script(fbExtract), REDDIT_SCRIPT: script(redditExtract),
};
