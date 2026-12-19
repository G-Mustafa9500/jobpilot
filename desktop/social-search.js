"use strict";
// Searches hiring posts on social sites with the user's own logged-in window.
// It only reads what the site shows. Nothing is posted, liked, followed or sent.
const social = require("./social");

const FB_TTL = 15 * 60 * 1000;
const REDDIT_BOARD = "forhire";
const REDDIT_SEEKER = /(for hire|seeking|looking for (a )?(job|work|opportunit)|open to work|available for)/i;

// Only real Facebook group links are accepted; anything else is rejected before it is stored or opened.
function fbGroupUrl(s) {
  const m = /^https?:\/\/(?:www\.|m\.|web\.)?facebook\.com\/groups\/([A-Za-z0-9._-]{1,100})\/?(?:[?#].*)?$/i.exec(String(s || "").trim());
  return m ? `https://www.facebook.com/groups/${m[1]}/` : "";
}

function postsToJobs(posts, query) {
  const seen = new Set();
  const jobs = [];
  for (const p of Array.isArray(posts) ? posts : []) {
    const j = social.postToJob(p);
    if (!j || !social.matchesQuery(j.text, query) || seen.has(j.url)) continue;
    seen.add(j.url);
    jobs.push(j);
    if (jobs.length >= 25) break;
  }
  return jobs;
}

function createSocialSearch({ store, ensureScraperWindow, loadUrl, wait, waitPastChallenge }) {
  // Group feeds are loaded once and filtered for every keyword, so a run opens each group once.
  const fbCache = { at: 0, key: "", posts: [] };

  const onLogin = (win) => /\/(login|checkpoint|i\/flow\/login)(\/|\?|$)/.test(win.webContents.getURL());

  // The monthly "Ask HN: Who is hiring?" threads are posted by the account "whoishiring".
  const hnThreads = { at: 0, ids: [] };
  async function hnGet(url) {
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`Hacker News search failed (HTTP ${res.status}).`);
    return res.json();
  }

  async function hn(query, remote) {
    if (Date.now() - hnThreads.at > 60 * 60 * 1000 || !hnThreads.ids.length) {
      const d = await hnGet("https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=8");
      const ids = (Array.isArray(d.hits) ? d.hits : []).filter((h) => /who is hiring/i.test(h.title || "")).slice(0, 2).map((h) => String(h.objectID));
      if (!ids.length) return { error: "Could not find the latest Hacker News hiring thread." };
      hnThreads.at = Date.now();
      hnThreads.ids = ids;
    }
    const jobs = [];
    const seen = new Set();
    for (const id of hnThreads.ids) { // this month and last month
      const d = await hnGet(
        `https://hn.algolia.com/api/v1/search?tags=comment,story_${encodeURIComponent(id)}&hitsPerPage=100&restrictSearchableAttributes=comment_text` +
        `&query=${encodeURIComponent(query + (remote ? " remote" : ""))}`
      );
      for (const h of Array.isArray(d.hits) ? d.hits : []) {
        if (String(h.parent_id) !== String(id)) continue; // top-level job posts only, not replies
        const j = social.hnToJob(h);
        if (!j || !social.matchesQuery(j.text, query) || seen.has(j.url)) continue;
        seen.add(j.url);
        jobs.push(j);
      }
    }
    return { jobs: jobs.slice(0, 25) };
  }

  async function x(query, remote) {
    const win = ensureScraperWindow(false);
    const q = `(hiring OR "we're hiring" OR "we are hiring") ${query}${remote ? " remote" : ""} -"open to work" -filter:replies`;
    await loadUrl(win, `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query&f=live`);
    await wait(3000);
    const noSession = { error: "X session not found. Open Login Manager → X and log in again." };
    if (onLogin(win)) return noSession;
    const blocked = await waitPastChallenge(win, "X");
    if (blocked) return { error: blocked };
    const raw = await win.webContents.executeJavaScript(social.X_SCRIPT);
    if (!raw.length && onLogin(win)) return noSession;
    return { jobs: postsToJobs(raw, query) };
  }

  async function facebook(query) {
    const win = ensureScraperWindow(false);
    const noSession = { error: "Facebook session not found. Open Login Manager → Facebook and log in again." };
    const groups = (store.get("fbGroups", []) || []).map(fbGroupUrl).filter(Boolean);
    let raw = [];
    if (groups.length) {
      const key = groups.join(",");
      if (Date.now() - fbCache.at > FB_TTL || fbCache.key !== key) {
        const all = [];
        for (const g of groups) {
          await loadUrl(win, g).catch(() => null);
          await wait(3500);
          if (onLogin(win)) return noSession;
          const blocked = await waitPastChallenge(win, "Facebook");
          if (blocked) return { error: blocked };
          const part = await win.webContents.executeJavaScript(social.FB_SCRIPT).catch(() => []);
          all.push(...part);
          await wait(3000 + Math.random() * 3000);
        }
        fbCache.at = Date.now();
        fbCache.key = key;
        fbCache.posts = all;
      }
      raw = fbCache.posts;
    } else {
      // No groups saved: use Facebook's own post search (it only shows what the account is allowed to see).
      await loadUrl(win, `https://www.facebook.com/search/posts/?q=${encodeURIComponent("hiring " + query)}`);
      await wait(3500);
      if (onLogin(win)) return noSession;
      const blocked = await waitPastChallenge(win, "Facebook");
      if (blocked) return { error: blocked };
      raw = await win.webContents.executeJavaScript(social.FB_SCRIPT);
    }
    return { jobs: postsToJobs(raw, query) };
  }

  async function reddit(query) {
    const win = ensureScraperWindow(false);
    // Reddit's public search needs no login. Search all of Reddit plus r/forhire, the biggest hiring board.
    const urls = [
      `https://www.reddit.com/search/?q=${encodeURIComponent("[hiring] " + query)}&sort=new&t=month`,
      `https://www.reddit.com/r/${REDDIT_BOARD}/search/?q=${encodeURIComponent("hiring " + query)}&restrict_sr=1&sort=new&t=month`,
    ];
    const jobs = [];
    const seen = new Set();
    let lastError = "";
    for (const url of urls) {
      try {
        await loadUrl(win, url);
        await wait(3500);
        const blocked = await waitPastChallenge(win, "Reddit");
        if (blocked) return { error: blocked };
        const raw = await win.webContents.executeJavaScript(social.REDDIT_SCRIPT);
        for (const r of raw) {
          if (!/^https:\/\/www\.reddit\.com\/r\/[^/]+\/comments\//.test(r.url) || seen.has(r.url)) continue;
          // Keep [HIRING] posts that mention the search; drop people offering or seeking work.
          if (!/hiring/i.test(r.title) || REDDIT_SEEKER.test(r.title) || !social.matchesQuery(r.title, query)) continue;
          seen.add(r.url);
          jobs.push({ title: r.title.slice(0, 110), company: r.sub ? `r/${r.sub}` : "Reddit", location: "", url: r.url.slice(0, 500), post: true });
        }
      } catch (err) {
        lastError = err.message;
      }
      await wait(1500);
    }
    if (!jobs.length && lastError) return { error: `Reddit: ${lastError}` };
    return { jobs: jobs.slice(0, 25) };
  }

  return async function searchSocial(site, query, remote) {
    if (site === "hn") return hn(query, remote);
    if (site === "x") return x(query, remote);
    if (site === "facebook") return facebook(query);
    if (site === "reddit") return reddit(query);
    return { error: "Unknown site." };
  };
}

module.exports = { createSocialSearch, fbGroupUrl, postsToJobs };
