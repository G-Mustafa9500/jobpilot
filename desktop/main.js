const { app, BrowserWindow, ipcMain, shell, session, powerSaveBlocker, safeStorage } = require("electron");
const path = require("path");
const Store = require("electron-store");

const store = new Store();
const { createSocialSearch, fbGroupUrl } = require("./social-search");
const { createSecrets } = require("./secrets");
const { createLeadSearch, SOURCES: LEAD_SOURCES } = require("./lead-search");
const crypto = require("crypto");
const secrets = createSecrets({ store, safeStorage }); // password and AI keys are encrypted at rest

let mainWin = null;
let scraperWin = null; // hidden window for job site browsing
let loginSite = null;  // site whose login window is currently open
let loginOpenedAt = 0;
let jpToken = null;    // JobPilot session token, kept in the main process only

const FREE_PLAN = { name: "Free", dailyFinds: 10, autoApply: false, unlimited: false };
const OWNER_PLAN = { name: "Owner", dailyFinds: 0, autoApply: true, unlimited: true };
const OWNER_EMAILS = ["g.mustafa9500@gmail.com"];

const SITES = {
  linkedin:  { label: "LinkedIn",  loginUrl: "https://www.linkedin.com/login" },
  indeed:    { label: "Indeed",    loginUrl: "https://secure.indeed.com/account/login" },
  glassdoor: { label: "Glassdoor", loginUrl: "https://www.glassdoor.com/profile/login_input.htm" },
  bayt:      { label: "Bayt",      loginUrl: "https://www.bayt.com/en/login/" },
  // Hiring posts. They only get read, never posted to. `cookie` is how a real login is recognised.
  x:         { label: "X (Twitter) hiring posts", loginUrl: "https://x.com/i/flow/login", cookie: "auth_token", kind: "social" },
  facebook:  { label: "Facebook groups", loginUrl: "https://www.facebook.com/login/", cookie: "c_user", kind: "social" },
  reddit:    { label: "Reddit hiring posts", noLogin: true, kind: "social" },
  hn:        { label: "Hacker News: Who is hiring", noLogin: true, kind: "social" },
};

const keyCooldown = new Map(); // api key -> timestamp until which it is skipped

// ── Main window ──────────────────────────────────────────────
function createMainWindow() {
  mainWin = new BrowserWindow({
    width: 1100,
    height: 750,
    minWidth: 800,
    minHeight: 600,
    title: "JobPilot",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWin.loadFile(path.join(__dirname, "renderer", "index.html"));

  if (process.argv.includes("--dev")) {
    mainWin.webContents.openDevTools();
  }
}

// ── Scraper window (shown when user logs in to job sites) ────
function ensureScraperWindow(visible = false) {
  if (scraperWin && !scraperWin.isDestroyed()) {
    if (visible) scraperWin.show();
    return scraperWin;
  }

  scraperWin = new BrowserWindow({
    width: 1200,
    height: 800,
    show: visible,
    title: "JobPilot — Job Browser",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  scraperWin.on("closed", async () => {
    scraperWin = null;
    const site = loginSite;
    loginSite = null;
    if (!site) return;
    // LinkedIn: verify via its auth cookie. Other sites can't be verified, so a window
    // closed within 15s is treated as "skipped" rather than "logged in".
    let loggedIn = Date.now() - loginOpenedAt > 15_000;
    const cookieName = site === "linkedin" ? "li_at" : SITES[site]?.cookie;
    if (cookieName) {
      const c = await session.defaultSession.cookies.get({ name: cookieName }).catch(() => []);
      loggedIn = c.length > 0;
    }
    const sites = store.get("sites", {});
    sites[site] = { loggedIn, at: Date.now() };
    store.set("sites", sites);
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send("scraper:login-closed", { site, loggedIn });
  });
  return scraperWin;
}

// ── IPC handlers ─────────────────────────────────────────────

// Settings
ipcMain.handle("settings:get", () => secrets.publicSettings());
ipcMain.handle("settings:set", (_, data) => {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;

  // Explicit allowlist — only known keys with their expected types are written.
  // The password and AI keys are not in this list: they are encrypted with the OS key store (see below).
  const STRING_KEYS = ["jpUrl", "jpEmail", "aiProvider", "aiModel", "firstName", "lastName", "phone"];

  if ("jpPassword" in data) {
    if (typeof data.jpPassword !== "string" || data.jpPassword.length > 200) return false;
    if (data.jpPassword) secrets.setString("jpPassword", data.jpPassword); // empty means "keep the saved one"
  }

  for (const key of STRING_KEYS) {
    if (key in data) {
      const val = data[key];
      if (typeof val !== "string") return false;
      store.set(key, val);
    }
  }

  for (const [key, max] of [["leadOffer", 600], ["leadKeywords", 300]]) {
    if (key in data) {
      if (typeof data[key] !== "string" || data[key].length > max) return false;
      store.set(key, data[key]);
    }
  }

  if ("fbGroups" in data) {
    const g = data.fbGroups;
    if (!Array.isArray(g) || g.length > 20) return false;
    const clean = g.map(fbGroupUrl);
    if (clean.some((u) => !u)) return false; // only real Facebook group links are stored
    store.set("fbGroups", [...new Set(clean)]);
  }

  if ("aiKeys" in data) {
    const k = data.aiKeys;
    if (!Array.isArray(k) || k.length > 20) return false;
    if (!k.every((x) => typeof x === "string" && x.length >= 8 && x.length <= 400)) return false;
    const keys = secrets.resolveMasked(k, secrets.getList("aiKeys"));
    if (!keys.every((x) => x.length >= 8 && x.length <= 400)) return false;
    secrets.setList("aiKeys", keys);
  }

  if ("rules" in data) {
    const r = data.rules;
    if (!r || typeof r !== "object" || Array.isArray(r)) return false;
    const RULE_KEYS = {
      score:     "number",
      maxday:    "number",
      titles:    "string",
      locations: "string",
      exclude:   "string",
      mode:      "string",
    };
    const sanitized = {};
    for (const [k, t] of Object.entries(RULE_KEYS)) {
      if (k in r) {
        if (typeof r[k] !== t) return false;
        sanitized[k] = r[k];
      }
    }
    store.set("rules", sanitized);
  }

  return true;
});

// Open external links in real browser — only http/https allowed
ipcMain.handle("shell:open", (_, url) => {
  if (typeof url !== "string") return;
  let parsed;
  try { parsed = new URL(url); } catch { return; }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return;
  return shell.openExternal(url);
});

// Open job site for login — user logs in normally, we store the session
ipcMain.handle("scraper:open-login", (_, site) => {
  const target = Object.hasOwn(SITES, site) ? SITES[site].loginUrl : null;
  if (!target) return { error: "Unknown site." };

  const win = ensureScraperWindow(true);
  loginSite = site;
  loginOpenedAt = Date.now();
  win.loadURL(target);
  win.setTitle(`JobPilot — Log in to ${SITES[site].label}`);
  return { ok: true };
});

ipcMain.handle("sites:get", () => ({ sites: SITES, state: store.get("sites", {}) }));
// The plan is decided from the email the server returned after a successful login
// (password verified server-side), never from the locally typed email alone.
let plan = FREE_PLAN;
ipcMain.handle("plan:get", () => plan);

// ── Daily quota (free plan) ───────────────────────────────────
const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
function quotaState() {
  const q = store.get("quota", {});
  const used = q.date === today() ? q.used || 0 : 0;
  if (plan.unlimited) return { used, limit: 0, remaining: Number.MAX_SAFE_INTEGER, unlimited: true };
  return { used, limit: plan.dailyFinds, remaining: Math.max(0, plan.dailyFinds - used) };
}
ipcMain.handle("quota:get", () => quotaState());
ipcMain.handle("quota:consume", () => {
  const { used } = quotaState();
  store.set("quota", { date: today(), used: used + 1 });
  return quotaState();
});

// ── JobPilot web app access (main process: no CORS, no forbidden headers) ──
function jpBase() {
  const raw = String(store.get("jpUrl", "")).trim().replace(/\/$/, "");
  let u;
  try { u = new URL(raw); } catch { return null; }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return null;
  return u.origin;
}

async function jpLoginMain() {
  const base = jpBase();
  const email = store.get("jpEmail", "");
  const password = secrets.getString("jpPassword");
  if (!base || !email || !password) return { error: "Enter your JobPilot URL, email and password in Settings." };
  try {
    const r = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(30_000),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.token) { jpToken = null; plan = FREE_PLAN; return { error: data.error || `Login failed (HTTP ${r.status}).` }; }
    jpToken = data.token;
    const serverEmail = String(data.user?.email || "").toLowerCase();
    plan = OWNER_EMAILS.includes(serverEmail) ? OWNER_PLAN : FREE_PLAN;
    return { ok: true };
  } catch {
    jpToken = null;
    plan = FREE_PLAN;
    return { error: "Could not reach the JobPilot server." };
  }
}
ipcMain.handle("jp:connect", () => jpLoginMain());

// ── Sessions (one record per "Let's Start" run, kept on this computer only) ──
const clip = (v, n) => String(v ?? "").slice(0, n);
function cleanSession(s) {
  if (!s || typeof s !== "object" || typeof s.id !== "string" || !/^[\w-]{1,40}$/.test(s.id)) return null;
  const jobs = (Array.isArray(s.jobs) ? s.jobs : []).slice(0, 200).map((j) => ({
    id: clip(j?.id, 40), title: clip(j?.title, 200), company: clip(j?.company, 200),
    site: clip(j?.site, 40), url: /^https?:\/\//.test(String(j?.url)) ? clip(j.url, 500) : "",
    score: Number.isFinite(+j?.score) ? Math.max(0, Math.min(100, +j.score)) : null,
    verdict: clip(j?.verdict, 20),
  })).filter((j) => /^[A-Za-z0-9]{1,40}$/.test(j.id));
  return {
    id: s.id,
    startedAt: Number.isFinite(+s.startedAt) ? +s.startedAt : Date.now(),
    endedAt: Number.isFinite(+s.endedAt) ? +s.endedAt : null,
    status: ["running", "done", "stopped", "failed"].includes(s.status) ? s.status : "done",
    titles: clip(s.titles, 300), locations: clip(s.locations, 300),
    sites: (Array.isArray(s.sites) ? s.sites : []).slice(0, 10).map((x) => clip(x, 40)),
    jobs,
  };
}
ipcMain.handle("sessions:list", () => store.get("sessions", []));
ipcMain.handle("sessions:upsert", (_, s) => {
  const c = cleanSession(s);
  if (!c) return { ok: false };
  const all = store.get("sessions", []).filter((x) => x.id !== c.id);
  all.unshift(c);
  store.set("sessions", all.sort((a, b) => b.startedAt - a.startedAt).slice(0, 50));
  return { ok: true };
});
ipcMain.handle("sessions:delete", (_, id) => {
  store.set("sessions", store.get("sessions", []).filter((x) => x.id !== id));
  return { ok: true };
});

// ── Assisted apply ──────────────────────────────────────────────
const applyEngine = require("./apply");
const APPLY_DAILY_SUBMIT_CAP = 10;
// Identity (name, email, phone, links, city/country) is read from the saved Profile. Only the
// answers a CV cannot hold live here, and they are edited on the Profile page.
const APPLY_DEFAULTS = { sponsorship: "", workAuth: "", relocate: "" };
const yn = (v) => (v === "yes" || v === "no" ? v : "");
function cleanApplyProfile(a) {
  return { sponsorship: yn(a?.sponsorship), workAuth: yn(a?.workAuth), relocate: yn(a?.relocate) };
}
function personFromProfile(structured) {
  const c = structured.contact || {};
  const parts = String(structured.fullName || "").trim().split(/\s+/).filter(Boolean);
  const loc = String(c.location || "").split(",").map((x) => x.trim()).filter(Boolean);
  const link = (re) => (c.links || []).find((l) => re.test(l)) || "";
  const other = (c.links || []).find((l) => !/linkedin\.com|github\.com/i.test(l)) || "";
  return {
    firstName: parts[0] || "", lastName: parts.slice(1).join(" "),
    email: String(c.email || "").trim(), phone: String(c.phone || "").trim(),
    city: loc[0] || "", country: loc.length > 1 ? loc[loc.length - 1] : "",
    linkedin: link(/linkedin\.com/i), github: link(/github\.com/i), website: other,
  };
}
// Merge the job-specific CV edits into the saved profile. Only reword what already exists:
// summary, bullets of matching roles, and skill order. Nothing is invented or removed.
function tailoredProfile(structured, tcv) {
  const out = { ...structured };
  const t = (v, n) => String(v ?? "").trim().slice(0, n);
  if (!tcv || typeof tcv !== "object") return out;
  if (t(tcv.summary, 3000)) out.summary = t(tcv.summary, 3000);
  const hl = Array.isArray(tcv.experienceHighlights) ? tcv.experienceHighlights : [];
  out.experience = (structured.experience || []).map((e) => {
    const m = hl.find((h) => t(h?.company, 200).toLowerCase() === String(e.company || "").trim().toLowerCase() && t(h?.role, 200).toLowerCase() === String(e.title || "").trim().toLowerCase());
    const bullets = Array.isArray(m?.bullets) ? m.bullets.map((b) => t(b, 1000)).filter(Boolean).slice(0, 5) : [];
    return bullets.length ? { ...e, bullets } : e;
  });
  const first = (Array.isArray(tcv.skillsToEmphasise) ? tcv.skillsToEmphasise : []).map((s) => t(s, 100).toLowerCase());
  const skills = structured.skills || [];
  out.skills = [...skills.filter((s) => first.includes(s.toLowerCase())), ...skills.filter((s) => !first.includes(s.toLowerCase()))];
  return out;
}

ipcMain.handle("apply:profile:get", () => ({ ...APPLY_DEFAULTS, ...store.get("applyProfile", {}) }));
ipcMain.handle("apply:profile:set", (_, a) => { store.set("applyProfile", cleanApplyProfile(a)); return { ok: true }; });
function applyCapState() {
  const c = store.get("applyCap", {});
  const used = c.date === today() ? c.used || 0 : 0;
  return { used, limit: APPLY_DAILY_SUBMIT_CAP, remaining: Math.max(0, APPLY_DAILY_SUBMIT_CAP - used) };
}
ipcMain.handle("apply:cap", () => applyCapState());

// Every apply attempt is written down so the Dashboard can show a real report for the day.
ipcMain.handle("applylog:add", (_, e) => {
  const t = (v, n) => String(v ?? "").trim().slice(0, n);
  const result = ["submitted", "left", "error"].includes(e?.result) ? e.result : "error";
  const log = store.get("applyLog", []);
  log.push({ ts: Date.now(), jobId: t(e?.jobId, 40), title: t(e?.title, 200), company: t(e?.company, 200), host: t(e?.host, 100), result, note: t(e?.note, 300), auto: e?.auto === true });
  store.set("applyLog", log.slice(-500));
  return true;
});
ipcMain.handle("applylog:list", () => store.get("applyLog", []));

// Memory of every job ever found, kept on this computer. It survives deleting jobs or sessions and the
// server's 200-job list limit, so a job is never analyzed (or applied to) twice.
ipcMain.handle("seen:get", () => store.get("seenJobs", []));
ipcMain.handle("seen:add", (_, keys) => {
  if (!Array.isArray(keys)) return false;
  const clean = keys.filter((k) => typeof k === "string" && k.length > 2 && k.length < 400).slice(0, 500);
  const all = [...new Set([...store.get("seenJobs", []), ...clean])];
  store.set("seenJobs", all.slice(-20000));
  return true;
});
ipcMain.handle("seen:clear", () => { store.set("seenJobs", []); return true; });

// Keep the computer awake while a long run is working, so it keeps going when you walk away.
let awakeId = null;
ipcMain.handle("run:awake", (_, on) => {
  if (on && awakeId === null) awakeId = powerSaveBlocker.start("prevent-app-suspension");
  if (!on && awakeId !== null) { powerSaveBlocker.stop(awakeId); awakeId = null; }
  return true;
});

ipcMain.handle("apply:run", async (_, req) => {
  try {
    if (!plan.autoApply) return { error: "Applying from JobPilot is not available on the Free plan." };
    if (!req || typeof req.url !== "string" || req.url.length > 500 || !/^https?:\/\//i.test(req.url)) return { error: "Invalid job link." };
    const structured = req.structured;
    if (!structured || typeof structured !== "object" || JSON.stringify(structured).length > 80_000) return { error: "Save your profile first." };
    const coverLetter = typeof req.coverLetter === "string" ? req.coverLetter.slice(0, 10_000) : "";

    const extras = { ...APPLY_DEFAULTS, ...store.get("applyProfile", {}) };
    const person = { ...personFromProfile(structured), ...extras };
    if (!person.firstName || !person.email || !person.phone) {
      return { error: "Your Profile needs a name, email and phone. Add them to your CV text and save the profile again." };
    }
    const cap = applyCapState();
    // Opt-in "complete everything": AI answers open questions, ticks consent boxes, waits for a captcha.
    const full = req.auto === true;
    const jobId = typeof req.jobId === "string" && /^[a-f0-9]{24}$/i.test(req.jobId) ? req.jobId : "";
    const answerQuestions = full && jobId ? async (qs) => {
      const r = await apiCall({ path: `/api/jobs/${jobId}/answers`, method: "POST", body: { questions: qs }, ai: true });
      return r.ok ? r.data?.answers || {} : {};
    } : null;
    // "Current company" only when the newest job on the CV has no end date (i.e. it is still ongoing).
    const latest = Array.isArray(structured.experience) ? structured.experience[0] : null;
    const currentCompany = latest && /^$|present|current|now|ongoing/i.test(String(latest.end || "").trim()) ? String(latest.company || "").slice(0, 200) : "";
    const resumeFile = await applyEngine.buildResumePdf(tailoredProfile(structured, req.tailoredCv));
    // Automatic runs work in the background; the window only comes forward for a captcha.
    const win = ensureScraperWindow(req.auto !== true);
    if (req.auto === true && !win.isDestroyed()) win.hide();
    const report = await applyEngine.runAssistedApply(
      { win, loadUrl, answerQuestions },
      { url: req.url, person, coverLetter, resumeFile, currentCompany, autoSubmit: req.auto === true && cap.remaining > 0, complete: full },
    );
    if (req.auto === true && cap.remaining <= 0 && !report.submitted) {
      report.note = `Daily limit of ${cap.limit} automatic submissions reached. ${report.note}`.trim();
    }
    if (req.auto === true && !win.isDestroyed()) win.hide();
    if (report.submitted) store.set("applyCap", { date: today(), used: cap.used + 1 });
    return report;
  } catch (err) {
    return { error: err.message || "Could not run the application." };
  }
});

// Create a JobPilot account from the desktop app, using the email/password saved in Settings.
ipcMain.handle("jp:register", async () => {
  const base = jpBase();
  const email = store.get("jpEmail", "");
  const password = secrets.getString("jpPassword");
  if (!base || !email || !password) return { error: "Enter your JobPilot URL, email and password first." };
  try {
    const r = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(30_000),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.token) {
      const msg = r.status === 409 ? "An account with this email already exists. Use Save & Connect to sign in." : data.error;
      return { error: msg || `Could not create the account (HTTP ${r.status}).` };
    }
    jpToken = data.token;
    plan = OWNER_EMAILS.includes(String(data.user?.email || "").toLowerCase()) ? OWNER_PLAN : FREE_PLAN;
    return { ok: true };
  } catch {
    return { error: "Could not reach the JobPilot server." };
  }
});

const apiPathOk = (p) => typeof p === "string" && /^\/api\/[A-Za-z0-9/_\-.]*$/.test(p) && !p.includes("..") && !p.includes("//");

// A request that only reads or sets state can safely be repeated if the connection drops.
const SAFE_RETRY = new Set(["GET", "PATCH", "PUT", "DELETE"]);
async function rawApi(base, req, aiHeaders) {
  try {
    return await rawApiOnce(base, req, aiHeaders);
  } catch (err) {
    if (!SAFE_RETRY.has(req.method) || req.ai) throw err;
    await new Promise((r) => setTimeout(r, 2000));
    return rawApiOnce(base, req, aiHeaders);
  }
}
async function rawApiOnce(base, { path: p, method, body }, aiHeaders) {
  const r = await fetch(base + p, {
    method,
    headers: {
      "Content-Type": "application/json",
      Cookie: `jp_session=${jpToken}`,
      ...aiHeaders,
    },
    body: method === "POST" || method === "PUT" || method === "PATCH" ? JSON.stringify(body ?? {}) : undefined,
    signal: AbortSignal.timeout(120_000),
  });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, ok: r.ok, data };
}

async function apiCall(req) {
  const base = jpBase();
  if (!base) return { status: 0, ok: false, data: { error: "Set a valid JobPilot URL in Settings." } };
  if (!req || !apiPathOk(req.path) || (req.method !== "GET" && req.method !== "POST" && req.method !== "PUT" && req.method !== "PATCH" && req.method !== "DELETE")) {
    return { status: 0, ok: false, data: { error: "Invalid request." } };
  }
  if (!jpToken) {
    const l = await jpLoginMain();
    if (l.error) return { status: 401, ok: false, data: { error: l.error } };
  }

  try {
    if (!req.ai) {
      let res = await rawApi(base, req, {});
      if (res.status === 401 && jpToken && !(await jpLoginMain()).error) res = await rawApi(base, req, {});
      return res;
    }

    // AI request: try each saved key; skip ones that are rate-limited or rejected.
    const provider = store.get("aiProvider", "");
    const model = store.get("aiModel", "");
    let keys = secrets.getList("aiKeys");
    if (!keys.length && secrets.getString("aiKey")) keys = [secrets.getString("aiKey")];
    if (!provider || !model || !keys.length) {
      return { status: 400, ok: false, data: { error: "Add your AI provider, model and API key in Settings." } };
    }
    const now = Date.now();
    let last = null;
    let tried = 0;
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if ((keyCooldown.get(key) || 0) > now) continue;
      tried++;
      const hdr = { "x-ai-provider": provider, "x-ai-key": key, "x-ai-model": model };
      let res = await rawApi(base, req, hdr);
      if (res.status === 401 && /sign in/i.test(res.data?.error || "") && !(await jpLoginMain()).error) {
        res = await rawApi(base, req, hdr);
      }
      if (res.status === 429) { keyCooldown.set(key, now + 15 * 60_000); last = res; continue; }
      if (res.status === 401 && /API key/i.test(res.data?.error || "")) { keyCooldown.set(key, now + 24 * 3_600_000); last = res; continue; }
      return { ...res, keyNumber: i + 1, keyCount: keys.length };
    }
    return {
      status: last?.status || 429,
      ok: false,
      allKeysExhausted: true,
      data: { error: tried ? "All your API keys are rate-limited or invalid. Add another key in Settings, or try again later." : "All API keys are cooling down after hitting their limit. Try again in a few minutes or add another key." },
    };
  } catch (err) {
    const timedOut = err?.name === "TimeoutError" || err?.name === "AbortError";
    return {
      status: 0, ok: false,
      data: { error: timedOut
        ? "JobPilot took too long to answer (over 2 minutes). Check your internet and try again."
        : "Could not reach the JobPilot server. Check your internet connection and try again." },
    };
  }
}
ipcMain.handle("jp:api", (_, req) => apiCall(req));

// Search LinkedIn jobs
ipcMain.handle("scraper:search", async (_, { site, query, location, remote }) => {
  try {
    if (typeof query !== "string" || !query.trim() || query.length > 200) return { error: "Invalid search." };
    if (typeof location !== "string" || location.length > 200) return { error: "Invalid location." };
    if (!Object.hasOwn(SITES, site) && site !== "remotive") return { error: "Unknown site." };
    if (SITES[site]?.kind === "social") return await searchSocial(site, query.trim(), !!remote);
    const win = ensureScraperWindow(false);
    const url = buildSearchUrl(site, query, location, remote);
    await loadUrl(win, url);
    await wait(2500); // let page render

    // Without a session LinkedIn sends the search to its login wall or its home page; a real
    // results page always stays under /jobs/.
    const needsLogin = () => site === "linkedin" && !/^https:\/\/www\.linkedin\.com\/jobs\//.test(win.webContents.getURL());
    if (needsLogin()) {
      return { error: "LinkedIn session not found. Open Login Manager → LinkedIn and log in again." };
    }
    const blocked = await waitPastChallenge(win, SITES[site]?.label || site);
    if (blocked) return { error: blocked };

    const jobs = await win.webContents.executeJavaScript(
      getExtractScript(site)
    );
    // LinkedIn can redirect to its login wall after the page finished loading.
    if (!jobs.length && needsLogin()) {
      return { error: "LinkedIn session not found. Open Login Manager → LinkedIn and log in again." };
    }
    return { jobs };
  } catch (err) {
    return { error: err.message };
  }
});

// Fetch full job description from a job URL
ipcMain.handle("scraper:fetch-job", async (_, { url }) => {
  try {
    let parsed;
    try { parsed = new URL(url); } catch { return { error: "Invalid URL." }; }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return { error: "Invalid URL." };
    const win = ensureScraperWindow(false);
    await loadUrl(win, url);
    await wait(2000);
    const blocked = await waitPastChallenge(win, parsed.hostname);
    if (blocked) return { error: blocked };

    const data = await win.webContents.executeJavaScript(`
      (async function() {
        // Wait (up to ~10s) for the description to render on JS-heavy sites
        const sel = "[slot='text-body'],.jobs-description__content,.jobs-box__html-content, #job-details, .show-more-less-html__markup, #jobDescriptionText, [data-test='jobDescriptionContent'], [class*=JobDetails_jobDescription], .t-break";
        for (let i = 0; i < 20; i++) {
          const el = document.querySelector(sel);
          if ((el && el.innerText.trim().length > 200) || document.querySelector('script[type="application/ld+json"]')) break;
          await new Promise(r => setTimeout(r, 500));
        }
        // Try JSON-LD first
        const ld = Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
          .map(s => { try { return JSON.parse(s.textContent); } catch { return null; } })
          .find(d => d && d["@type"] === "JobPosting");
        if (ld) {
          const div = document.createElement("div");
          div.innerHTML = ld.description || "";
          return { title: ld.title || "", company: (ld.hiringOrganization || {}).name || "", description: div.innerText.trim() };
        }
        // Fallback: heuristic
        const title = document.querySelector("h1")?.innerText?.trim() || document.title;
        const desc = document.querySelector(
          sel + ",[class*=description],[class*=jobDescription],[id*=jobDescription],article,main"
        )?.innerText?.trim() || document.body.innerText.trim();
        return { title, company: "", description: desc.slice(0, 20000) };
      })()
    `);
    return { job: data };
  } catch (err) {
    return { error: err.message };
  }
});

// Allowed auto-apply field labels and max value lengths
const ALLOWED_APPLY_FIELDS = new Set(["first name", "last name", "email", "phone", "cover letter"]);

// Auto-apply: fill form fields on job application page
ipcMain.handle("scraper:auto-apply", async (_, { url, fields }) => {
  try {
    if (!plan.autoApply) return { error: "Auto-apply is not available on the Free plan." };
    // Validate URL
    if (typeof url !== "string") return { error: "Invalid URL." };
    let parsedUrl;
    try { parsedUrl = new URL(url); } catch { return { error: "Invalid URL." }; }
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") return { error: "Invalid URL." };

    // Validate fields — only allowed keys, string values, max 10 000 chars each
    if (!fields || typeof fields !== "object" || Array.isArray(fields)) return { error: "Invalid fields." };
    for (const [k, v] of Object.entries(fields)) {
      if (!ALLOWED_APPLY_FIELDS.has(k)) return { error: `Disallowed field: ${k}` };
      if (typeof v !== "string" || v.length > 10_000) return { error: `Invalid value for field: ${k}` };
    }

    const win = ensureScraperWindow(true); // show for auto-apply so user can monitor
    await loadUrl(win, url);
    await wait(2500);

    // Fill each field by label text or input name
    for (const [label, value] of Object.entries(fields)) {
      await win.webContents.executeJavaScript(`
        (function() {
          const inputs = Array.from(document.querySelectorAll("input,textarea,select"));
          const target = inputs.find(el => {
            const lbl = document.querySelector('label[for="' + el.id + '"]');
            return (lbl?.innerText?.toLowerCase().includes(${JSON.stringify(label.toLowerCase())})) ||
                   el.name?.toLowerCase().includes(${JSON.stringify(label.toLowerCase())}) ||
                   el.placeholder?.toLowerCase().includes(${JSON.stringify(label.toLowerCase())});
          });
          if (target) {
            target.focus();
            target.value = ${JSON.stringify(value)};
            target.dispatchEvent(new Event("input", { bubbles: true }));
            target.dispatchEvent(new Event("change", { bubbles: true }));
            return true;
          }
          return false;
        })()
      `);
      await wait(200);
    }
    return { ok: true, message: "Fields filled. Review before submitting." };
  } catch (err) {
    return { error: err.message };
  }
});

// ── Helpers ──────────────────────────────────────────────────
function buildSearchUrl(site, query, location, remote) {
  const q = encodeURIComponent(query);
  const l = encodeURIComponent(location || "");
  if (site === "linkedin") {
    return `https://www.linkedin.com/jobs/search/?keywords=${q}&location=${l}${remote ? "&f_WT=2" : ""}`;
  }
  if (site === "indeed") {
    const loc = (location || "").toLowerCase();
    const domains = { pakistan: "pk", karachi: "pk", lahore: "pk", islamabad: "pk", uae: "ae", dubai: "ae", "abu dhabi": "ae",
      saudi: "sa", riyadh: "sa", jeddah: "sa", india: "in", "united kingdom": "uk", london: "uk", canada: "ca", toronto: "ca" };
    const hit = Object.keys(domains).find((k) => loc.includes(k));
    return `https://${hit ? domains[hit] : "www"}.indeed.com/jobs?q=${q}&l=${l}${remote ? "&remotejob=032b3046-06a3-4876-8dfd-474eb5e7ed11" : ""}`;
  }
  if (site === "glassdoor") {
    return `https://www.glassdoor.com/Job/jobs.htm?sc.keyword=${q}&locKeyword=${l}${remote ? "&remoteWorkType=1" : ""}`;
  }
  if (site === "bayt") {
    const slug = query.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "jobs";
    const loc = (location || "").toLowerCase();
    const countries = { pakistan: "pakistan", karachi: "pakistan", lahore: "pakistan", islamabad: "pakistan",
      uae: "uae", dubai: "uae", "abu dhabi": "uae", saudi: "saudi-arabia", riyadh: "saudi-arabia", jeddah: "saudi-arabia",
      qatar: "qatar", doha: "qatar", kuwait: "kuwait", bahrain: "bahrain", oman: "oman", egypt: "egypt", cairo: "egypt", jordan: "jordan" };
    const hit = Object.keys(countries).find((k) => loc.includes(k));
    return `https://www.bayt.com/en/${hit ? countries[hit] : "international"}/jobs/${slug}-jobs/`;
  }
  return `https://remotive.com/remote-jobs?search=${q}`;
}

function getExtractScript(site) {
  if (site === "linkedin") {
    // LinkedIn's class names and URL shapes change often, so collect job ids from several signals:
    // data attributes, /jobs/view/<id> or /jobs/view/<slug>-<id> links, and currentJobId= links.
    return `
      (async function() {
        const sleep = (ms) => new Promise(r => setTimeout(r, ms));
        const SEL = "[data-occludable-job-id], [data-job-id], [data-entity-urn*='jobPosting'], a[href*='/jobs/view/'], a[href*='currentJobId=']";
        const collect = () => {
          const found = new Map();
          for (const el of document.querySelectorAll(SEL)) {
            const raw = el.getAttribute("data-occludable-job-id") || el.getAttribute("data-job-id") ||
                        el.getAttribute("data-entity-urn") || el.getAttribute("href") || "";
            const id = (raw.match(/currentJobId=(\\d{6,})/) || raw.match(/(\\d{6,})/) || [])[1];
            if (id && !found.has(id)) found.set(id, el);
          }
          return found;
        };
        for (let i = 0; i < 30 && collect().size === 0; i++) await sleep(500);

        const list = document.querySelector(".jobs-search-results-list, .scaffold-layout__list > div, .scaffold-layout__list");
        for (let i = 0; i < 6; i++) {
          if (list) list.scrollTop = list.scrollHeight; else window.scrollBy(0, 1500);
          await sleep(600);
        }

        const clean = (s) => (s || "").split("\\n")[0].replace(/ with verification$/i, "").trim();
        const jobs = [];
        for (const [id, el] of collect()) {
          const card = el.closest("li, [data-occludable-job-id], [data-job-id], .base-card, .job-card-container") || el;
          const title = clean(
            card.querySelector(".job-card-list__title--link, .job-card-list__title, .base-search-card__title")?.innerText ||
            card.querySelector("a[aria-label]")?.getAttribute("aria-label") ||
            card.querySelector("strong")?.innerText || ""
          );
          if (!title) continue;
          const lines = (card.innerText || "").split("\\n").map(s => s.trim()).filter(Boolean).filter(s => !s.startsWith(title));
          const company = clean(card.querySelector(".artdeco-entity-lockup__subtitle, .base-search-card__subtitle, .job-card-container__primary-description")?.innerText) || lines[0] || "";
          const location = clean(card.querySelector(".artdeco-entity-lockup__caption, .job-search-card__location, .job-card-container__metadata-item")?.innerText) || lines[1] || "";
          jobs.push({ title, company, location, url: "https://www.linkedin.com/jobs/view/" + id + "/" });
          if (jobs.length >= 25) break;
        }
        return jobs;
      })()
    `;
  }
  if (site === "indeed") {
    return `
      (function() {
        const cards = Array.from(document.querySelectorAll("[data-testid='slider_item'], .job_seen_beacon"));
        return cards.slice(0, 25).map(card => ({
          title: card.querySelector("[data-testid='jobTitle'] span, .jobTitle span")?.innerText?.trim() || "",
          company: card.querySelector("[data-testid='company-name'], .companyName")?.innerText?.trim() || "",
          location: card.querySelector("[data-testid='text-location'], .companyLocation")?.innerText?.trim() || "",
          url: (() => { const h = card.querySelector("a[data-jk]")?.getAttribute("href"); return h ? new URL(h, location.href).href : ""; })(),
        })).filter(j => j.title);
      })()
    `;
  }
  if (site === "glassdoor") {
    return `
      (async function() {
        for (let i = 0; i < 30 && !document.querySelector('li[data-test="jobListing"]'); i++) await new Promise(r => setTimeout(r, 500));
        return Array.from(document.querySelectorAll('li[data-test="jobListing"]')).slice(0, 25).map(li => {
          const url = li.querySelector('a[data-test="job-link"]')?.href || "";
          const id = (url.match(/jobListingId=(\\d+)/) || [])[1];
          return {
            title: li.querySelector('[data-test="job-title"]')?.innerText?.trim() || "",
            company: (li.querySelector('[class*="EmployerProfile_compactEmployerName"], [class*="employerName"]')?.innerText || li.innerText.split("\\n")[0] || "").split("\\n")[0].trim(),
            location: li.querySelector('[data-test="emp-location"]')?.innerText?.trim() || "",
            url: id ? "https://www.glassdoor.com/partner/jobListing.htm?jobListingId=" + id : url,
          };
        }).filter(j => j.title && j.url);
      })()
    `;
  }
  if (site === "bayt") {
    return `
      (async function() {
        for (let i = 0; i < 30 && !document.querySelector('li[data-js-job]'); i++) await new Promise(r => setTimeout(r, 500));
        return Array.from(document.querySelectorAll('li[data-js-job]')).slice(0, 25).map(li => {
          const lines = li.innerText.split("\\n").map(s => s.trim()).filter(Boolean);
          return {
            title: li.querySelector("h2")?.innerText?.trim() || "",
            company: lines[1] || "",
            location: lines.find((l, i) => i > 1 && l.length < 40 && !/^summary:/i.test(l) && !/ago$/i.test(l) && l.toLowerCase() !== "remote") || "",
            url: li.querySelector("h2 a, a[href*='/jobs/']")?.href || "",
          };
        }).filter(j => j.title && j.url);
      })()
    `;
  }
  return "[]";
}

// Cloudflare-style human verification. We never try to solve it: we give a non-interactive
// check a few seconds to pass on its own, otherwise ask the user to complete it themselves.
async function waitPastChallenge(win, label) {
  const check = () => win.webContents.executeJavaScript(
    `document.title.includes("Just a moment") || !!document.querySelector('iframe[src*="challenges.cloudflare.com"], #challenge-running, #challenge-form, .cf-turnstile')`
  ).catch(() => false);
  for (let i = 0; i < 8; i++) {
    if (!(await check())) return null;
    await wait(1000);
  }
  return `${label} is asking for a human verification check. Open Login Manager → ${label}, complete the check in the window, close it, then try again.`;
}

function loadUrl(win, url, timeoutMs = 45_000) {
  return new Promise((resolve, reject) => {
    const wc = win.webContents;
    const finish = (fn, arg) => {
      clearTimeout(timer);
      wc.removeListener("did-finish-load", onOk);
      wc.removeListener("did-fail-load", onFail);
      fn(arg);
    };
    const onOk = () => finish(resolve);
    // -3 = ERR_ABORTED: fired when a redirect replaces the navigation; the real load follows.
    const onFail = (_e, code, desc, _url, isMainFrame) => {
      if (code === -3 || isMainFrame === false) return;
      finish(reject, new Error(desc));
    };
    const timer = setTimeout(() => finish(reject, new Error("The page took too long to load.")), timeoutMs);
    wc.on("did-finish-load", onOk);
    wc.on("did-fail-load", onFail);
    win.loadURL(url).catch(() => {}); // failures are reported through did-fail-load / the timeout
  });
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ── App lifecycle ─────────────────────────────────────────────
// ── Leads: people who posted that they need a developer, a website or an app ──
// Kept only on this computer. Nothing here sends a message to anyone.
const LEAD_STATUS = ["new", "pitched", "replied", "won", "skipped"];
const leadId = (url) => crypto.createHash("sha1").update(url).digest("hex").slice(0, 16);

ipcMain.handle("leads:search-one", async (_, { source, keyword } = {}) => {
  try {
    if (!LEAD_SOURCES.includes(source)) return { error: "Unknown source." };
    if (typeof keyword !== "string" || !keyword.trim() || keyword.length > 100) return { error: "Invalid keyword." };
    if (SITES[source]?.cookie && !store.get("sites", {})[source]?.loggedIn) {
      return { error: `${source === "x" ? "X" : "Facebook"}: log in first (Login Manager).`, needLogin: true };
    }
    const res = await searchLeads(source, keyword.trim());
    if (res.error) return { error: res.error };
    const all = store.get("leads", []);
    const known = new Set(all.map((l) => l.id));
    const added = [];
    for (const l of res.leads) {
      const id = leadId(l.url);
      if (known.has(id)) continue;
      known.add(id);
      added.push({ id, ...l, text: l.text.slice(0, 4000), keyword: keyword.trim(), status: "new", pitch: "", note: "", ts: Date.now() });
    }
    if (added.length) store.set("leads", [...added, ...all].slice(0, 1000));
    return { found: res.leads.length, added: added.length };
  } catch (err) {
    return { error: err.message };
  }
});
ipcMain.handle("leads:list", () => store.get("leads", []));
ipcMain.handle("leads:update", (_, { id, patch } = {}) => {
  if (typeof id !== "string" || !patch || typeof patch !== "object") return false;
  const all = store.get("leads", []);
  const lead = all.find((l) => l.id === id);
  if (!lead) return false;
  if ("status" in patch) { if (!LEAD_STATUS.includes(patch.status)) return false; lead.status = patch.status; }
  if ("pitch" in patch) { if (typeof patch.pitch !== "string" || patch.pitch.length > 3000) return false; lead.pitch = patch.pitch; }
  if ("note" in patch) { if (typeof patch.note !== "string" || patch.note.length > 1000) return false; lead.note = patch.note; }
  store.set("leads", all);
  return true;
});
ipcMain.handle("leads:remove", (_, id) => {
  if (typeof id !== "string") return false;
  store.set("leads", store.get("leads", []).filter((l) => l.id !== id));
  return true;
});

const searchSocial = createSocialSearch({ store, ensureScraperWindow, loadUrl, wait, waitPastChallenge });
const searchLeads = createLeadSearch({ store, ensureScraperWindow, loadUrl, wait, waitPastChallenge });
app.whenReady().then(() => {
  secrets.migrate(); // encrypts a password or keys that an older version saved in plain text
  createMainWindow();
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createMainWindow(); });
