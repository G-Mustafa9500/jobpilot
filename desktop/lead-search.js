"use strict";
// Finds people who posted that they need a developer / website / app. Read-only: it opens public
// pages or the user's own logged-in window and reads them. It never posts, messages or follows.
const social = require("./social");
const leads = require("./leads");
const { fbGroupUrl } = require("./social-search");

const FB_TTL = 15 * 60 * 1000;
// Hacker News is left out on purpose: its freelancer thread is almost only freelancers offering work.
const SOURCES = ["reddit", "x", "facebook"];
const REDDIT_BAD_TITLE = /(for hire|\[offer\]|\[task\]|hire me|available for)/i;

function createLeadSearch({ store, ensureScraperWindow, loadUrl, wait, waitPastChallenge }) {
  const fbCache = { at: 0, key: "", posts: [] };
  const onLogin = (win) => /\/(login|checkpoint|i\/flow\/login)(\/|\?|$)/.test(win.webContents.getURL());

  async function x(keyword) {
    const win = ensureScraperWindow(false);
    const q = `("need a developer" OR "looking for a developer" OR "need a website" OR "looking for a web developer" OR "can anyone build" OR "need an app") ${keyword} -"for hire" -"open to work" -filter:replies`;
    await loadUrl(win, `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query&f=live`);
    await wait(3000);
    const noSession = { error: "X session not found. Open Login Manager → X and log in again." };
    if (onLogin(win)) return noSession;
    const blocked = await waitPastChallenge(win, "X");
    if (blocked) return { error: blocked };
    const raw = await win.webContents.executeJavaScript(social.X_SCRIPT);
    if (!raw.length && onLogin(win)) return noSession;
    return { leads: raw.map((p) => leads.leadFromPost({ source: "x", ...p, keyword })).filter(Boolean) };
  }

  async function facebook(keyword) {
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
          all.push(...(await win.webContents.executeJavaScript(social.FB_SCRIPT).catch(() => [])));
          await wait(3000 + Math.random() * 3000);
        }
        fbCache.at = Date.now();
        fbCache.key = key;
        fbCache.posts = all;
      }
      raw = fbCache.posts;
    } else {
      await loadUrl(win, `https://www.facebook.com/search/posts/?q=${encodeURIComponent("need developer " + keyword)}`);
      await wait(3500);
      if (onLogin(win)) return noSession;
      const blocked = await waitPastChallenge(win, "Facebook");
      if (blocked) return { error: blocked };
      raw = await win.webContents.executeJavaScript(social.FB_SCRIPT);
    }
    return { leads: raw.map((p) => leads.leadFromPost({ source: "facebook", ...p, keyword })).filter(Boolean) };
  }

  // Reddit search only lists titles, so promising posts are opened to read what the person wrote.
  async function reddit(keyword) {
    const win = ensureScraperWindow(false);
    const urls = [
      `https://www.reddit.com/search/?q=${encodeURIComponent("need " + keyword)}&sort=new&t=month`,
      `https://www.reddit.com/r/forhire/search/?q=${encodeURIComponent("hiring " + keyword)}&restrict_sr=1&sort=new&t=month`,
    ];
    const cands = new Map();
    let lastError = "";
    for (const url of urls) {
      try {
        await loadUrl(win, url);
        await wait(3500);
        const blocked = await waitPastChallenge(win, "Reddit");
        if (blocked) return { error: blocked };
        for (const r of await win.webContents.executeJavaScript(social.REDDIT_SCRIPT)) {
          if (!/^https:\/\/www\.reddit\.com\/r\/[^/]+\/comments\//.test(r.url) || cands.has(r.url) || REDDIT_BAD_TITLE.test(r.title)) continue;
          cands.set(r.url, r);
        }
      } catch (err) {
        lastError = err.message;
      }
      await wait(1500);
    }
    if (!cands.size && lastError) return { error: `Reddit: ${lastError}` };

    const out = [];
    for (const r of [...cands.values()].slice(0, 10)) {
      try {
        await loadUrl(win, r.url);
        await wait(3000);
        const body = await win.webContents.executeJavaScript(`(document.querySelector("[slot='text-body']") || {}).innerText || ""`);
        const l = leads.leadFromPost({ source: "reddit", text: `${r.title}\n${body}`, author: r.sub ? `r/${r.sub}` : "Reddit", permalink: r.url, links: [], keyword });
        if (l) { l.title = r.title.slice(0, 120); out.push(l); }
      } catch { /* skip a post that will not open */ }
      await wait(1200);
    }
    return { leads: out };
  }

  return async function searchLeads(source, keyword) {
    if (!SOURCES.includes(source)) return { error: "Unknown source." };
    try {
      if (source === "x") return await x(keyword);
      if (source === "facebook") return await facebook(keyword);
      return await reddit(keyword);
    } catch (err) {
      const net = err && err.cause && err.cause.code;
      return { error: net ? `Network problem (${net}). Check your internet and try again.` : String((err && err.message) || err).slice(0, 200) };
    }
  };
}

module.exports = { createLeadSearch, SOURCES };
