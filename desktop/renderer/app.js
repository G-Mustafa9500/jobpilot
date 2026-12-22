/* global jp */
"use strict";

// ── State ──────────────────────────────────────────────────────
let settings = {};
let rules = {};
let searchResults = [];
let homeResults = [];
let plan = { name: "Free", dailyFinds: 10, autoApply: false };
let connected = false;
let sitesInfo = { sites: {}, state: {} };
// Public sources (Reddit, Hacker News) need no login; the others need a saved session.
const siteReady = (id) => !!(sitesInfo.sites[id]?.noLogin || sitesInfo.state[id]?.loggedIn);
let run = { active: false, stop: false };
const loginWaiters = {}; // site id -> resolve()

// First entry of each list is the recommended model for JobPilot's work
// (reading a CV into JSON and scoring job fit). Prices are per 1M tokens (input/output).
const MODEL_OPTIONS = {
  anthropic: [
    { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 — Recommended" },
    { id: "claude-haiku-5-5",  label: "Claude Haiku 5.5 — cheapest and fastest" },
    { id: "claude-opus-5-5",   label: "Claude Opus 5.5 — highest quality, costs more" },
  ],
  openai: [
    { id: "gpt-4.1",      label: "GPT-4.1 — Recommended" },
    { id: "gpt-4.1-mini", label: "GPT-4.1 mini — cheaper" },
    { id: "gpt-4o-mini",  label: "GPT-4o mini — cheapest" },
  ],
  openrouter: [
    { id: "anthropic/claude-sonnet-5.5", label: "Claude Sonnet 5.5 — Recommended ($2 / $10)" },
    { id: "anthropic/claude-haiku-5.5",  label: "Claude Haiku 5.5 — cheapest Claude ($0.10 / $0.50)" },
    { id: "anthropic/claude-opus-5.5",   label: "Claude Opus 5.5 — highest quality ($4 / $20)" },
    { id: "openai/gpt-4.1",              label: "GPT-4.1 ($2 / $8)" },
    { id: "google/gemini-3.6-flash",     label: "Gemini 3.6 Flash ($0.75 / $3.75)" },
    { id: "deepseek/deepseek-v3.2",      label: "DeepSeek V3.2 — budget ($0.28 / $0.42)" },
    { id: "openai/gpt-4o-mini",          label: "GPT-4o mini ($0.15 / $0.60)" },
  ],
  google: [
    { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash — Recommended (free tier available)" },
  ],
};
const OTHER_MODEL = "__other";

// ── Init ───────────────────────────────────────────────────────
(async function init() {
  settings = await jp.getSettings();
  rules = settings.rules || {};
  plan = await jp.planGet();
  loadSettingsForm();
  loadAiForm();
  loadRulesForm();
  loadHomeForm();
  updateConnectionBadge();
  await refreshSites();
  await refreshHome();
  if (settings.jpUrl && settings.jpEmail && settings.hasJpPassword) {
    await connectJp();
    refreshHome();
  }
})();

// ── Page / Tab navigation ──────────────────────────────────────
function showPage(name) {
  document.querySelector(`.nav-item[data-page="${name}"]`)?.click();
}

document.querySelectorAll(".nav-item[data-page]").forEach((el) => {
  el.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
    document.querySelectorAll(".page").forEach((p) => p.classList.remove("active"));
    el.classList.add("active");
    document.getElementById(`page-${el.dataset.page}`).classList.add("active");
    if (el.dataset.page === "home") refreshHome();
    if (el.dataset.page === "profile") loadProfile();
    if (el.dataset.page === "dashboard") loadDashboard();
    if (el.dataset.page === "sessions") loadSessions();
    if (el.dataset.page === "gmail") loadGmail();
    if (el.dataset.page === "leads") loadLeads();
  });
});

document.querySelectorAll(".tab[data-tab]").forEach((el) => {
  el.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    el.classList.add("active");
    const show = el.dataset.tab;
    document.getElementById("tab-search-form").style.display = show === "search-form" ? "block" : "none";
    document.getElementById("tab-search-results").style.display = show === "search-results" ? "block" : "none";
  });
});

// One delegated handler for every dynamic button. Inline onclick="" is blocked by the page CSP.
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el || el.disabled) return;
  const act = el.dataset.act;
  if (act === "view-manual") openExternal(searchResults[+el.dataset.i]?.url);
  else if (act === "analyze-manual") analyzeManual(+el.dataset.i, el);
  else if (act === "view-home") openExternal(homeResults[+el.dataset.i]?.url);
  else if (act === "details") showJobDetail(el.dataset.id);
  else if (act === "del-job") deleteJobWithConfirm(el.dataset.id);
  else if (act === "close-detail") closeDetail();
  else if (act === "gmail-check") checkGmailForJob(el.dataset.id);
  else if (act === "mark-applied") markApplied(el.dataset.id, el);
  else if (act === "apply-job") applyToJob(el.dataset.id);
  else if (act === "mark-applied-close") markApplied(el.dataset.id, el).then(closeDetail);
  else if (act === "session-toggle") document.getElementById(`sj-${el.dataset.sid}`)?.classList.toggle("open");
  else if (act === "session-del") deleteSession(el.dataset.sid, true);
  else if (act === "session-clear") deleteSession(el.dataset.sid, false);
  else if (act === "site-login") jp.openLogin(el.dataset.site);
  else if (act === "goto") showPage(el.dataset.page);
  else if (act === "lead-open") openExternal(leadsCache.find((l) => l.id === el.dataset.id)?.url);
  else if (act === "lead-pitch") draftPitch(el.dataset.id, el);
  else if (act === "lead-copy") copyPitch(el.dataset.id, el);
  else if (act === "lead-save") savePitch(el.dataset.id, el);
  else if (act === "lead-del") removeLead(el.dataset.id);
});

function openExternal(url) {
  if (url) jp.openUrl(url);
}


// ── Manual search (Find Jobs page) ─────────────────────────────
document.getElementById("btn-search").addEventListener("click", async () => {
  const query    = document.getElementById("s-query").value.trim();
  const location = document.getElementById("s-location").value.trim();
  const site     = document.getElementById("s-site").value;
  const remote   = document.getElementById("s-remote").checked;

  if (!query) { showAlert("search-alert", "warn", "Enter a job title or keywords."); return; }

  setSearchBusy(true);
  clearAlert("search-alert");

  const res = await jp.search({ site, query, location, remote });

  setSearchBusy(false);

  if (res.error) {
    if (res.error.includes("net::ERR") || res.error.includes("navigation")) {
      showAlert("search-alert", "warn", `Could not load ${site}. Make sure you are logged in first (Login Manager tab).`);
    } else {
      showAlert("search-alert", "error", res.error);
    }
    return;
  }

  searchResults = res.jobs || [];
  renderResults();
  document.querySelector('.tab[data-tab="search-results"]').click();
});

function renderResults() {
  const list = document.getElementById("results-list");
  document.getElementById("result-count").textContent = searchResults.length ? `(${searchResults.length})` : "";

  if (!searchResults.length) {
    list.innerHTML = `<p style="color:#888;font-size:13px">No results found. Try different keywords or log in to the job site first.</p>`;
    return;
  }

  list.innerHTML = searchResults.map((j, i) => `
    <div class="job-row">
      <div class="job-row-info">
        <div class="job-row-title">${esc(j.title)}</div>
        <div class="job-row-sub">${esc(j.company)}${j.location ? ` · ${esc(j.location)}` : ""}</div>
      </div>
      <div class="job-row-actions">
        <button class="btn btn-outline btn-sm" data-act="view-manual" data-i="${i}">View</button>
        <button class="btn btn-primary btn-sm" data-act="analyze-manual" data-i="${i}" ${!connected ? "disabled title='Connect to JobPilot first (Settings)'" : ""}>Analyze fit</button>
      </div>
    </div>
  `).join("");
}

function setSearchBusy(busy) {
  document.getElementById("btn-search").disabled = busy;
  document.getElementById("search-spinner").style.display = busy ? "inline-block" : "none";
}

// ── Analyze one job (shared by manual button and Let's Start) ──
async function analyzeOne(job) {
  // A social post already carries its own text; only job pages need to be opened.
  const fetched = job.text ? { job: { description: job.text } } : await jp.fetchJob(job.url);
  if (fetched.error) throw new Error(`Could not open the job page: ${fetched.error}`);
  const description = String(fetched.job?.description || "").trim().slice(0, 19500);
  if (description.length < 100) throw new Error("Could not read the job description (the page may need a login).");

  const body = {
    title: String(job.title || fetched.job?.title || "").slice(0, 200),
    company: String(job.company || fetched.job?.company || "").slice(0, 200),
    url: job.url && job.url.length <= 500 ? job.url : "",
    description,
  };
  const r = await jp.api({ path: "/api/jobs/analyze", method: "POST", body, ai: true });
  if (!r.ok) {
    const msg = r.data?.error || `Request failed (HTTP ${r.status})`;
    const err = new Error(msg);
    err.fatal = !!r.allKeysExhausted || r.status === 0 || r.status === 401 ||
      (r.status === 400 && /profile|AI provider|API key/i.test(msg));
    throw err;
  }

  const id = r.data.id;
  const d = await jp.api({ path: `/api/jobs/${encodeURIComponent(id)}`, method: "GET" });
  const fit = d.ok ? d.data?.job?.fit : null;
  return { id, score: fit?.score ?? null, verdict: fit?.verdict ?? null, keyNumber: r.keyNumber, keyCount: r.keyCount };
}

async function analyzeManual(i, btn) {
  const job = searchResults[i];
  if (!job) return;
  clearAlert("search-alert");
  // Manual analysis counts towards the same daily limit as Let's Start.
  const q = await jp.quotaGet();
  if (q.remaining <= 0) {
    showAlert("search-alert", "warn", `Daily limit reached (${q.limit}/${q.limit} finds on the ${plan.name} plan). It resets tomorrow.`);
    return;
  }
  if (btn) { btn.disabled = true; btn.textContent = "Analyzing…"; }
  try {
    const a = await analyzeOne(job);
    await jp.quotaConsume();
    refreshHome();
    showJobDetail(a.id);
    await maybeAutoApply(job, a.id);
  } catch (err) {
    showAlert("search-alert", "error", `Analyze failed: ${err.message}`);
  }
  if (btn) { btn.disabled = false; btn.textContent = "Analyze fit"; }
}

// ── Auto-apply (paid plans only) ───────────────────────────────
async function maybeAutoApply(job, jobId) {
  if (!plan.autoApply || !rules.mode || rules.mode === "off") return;

  const d = await jp.api({ path: `/api/jobs/${encodeURIComponent(jobId)}`, method: "GET" });
  const score = d.data?.job?.fit?.score ?? 0;
  if (score < Number(rules.score || 70)) return;

  const excluded = String(rules.exclude || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (excluded.some((x) => String(job.company || "").toLowerCase().includes(x))) return;

  const t = await jp.api({ path: `/api/jobs/${encodeURIComponent(jobId)}/tailor`, method: "POST", body: {}, ai: true });
  if (!t.ok) return;

  const fields = {
    "first name": settings.firstName || "",
    "last name":  settings.lastName  || "",
    "email":      settings.jpEmail   || "",
    "cover letter": t.data?.tailor?.coverLetter?.body || "",
    "phone":      settings.phone     || "",
  };
  const result = await jp.autoApply(job.url, fields);
  if (result.ok && rules.mode === "fill") {
    showAlert("search-alert", "info", `Auto-fill done for "${job.title}". Review the form and click Submit.`);
  }
}

// ── Home: checklist + "Let's Start" ────────────────────────────
function csv(s) {
  return String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
}

function loadHomeForm() {
  const auto = document.getElementById("h-auto");
  auto.checked = plan.autoApply && rules.mode === "auto";
  auto.disabled = !plan.autoApply;
  document.getElementById("h-auto-wrap").style.opacity = plan.autoApply ? "1" : "0.5";
  document.getElementById("h-titles").value = rules.titles || "";
  document.getElementById("h-locations").value = rules.locations || "";
}

async function refreshSites() {
  sitesInfo = await jp.sitesGet();
  renderSiteCards();
}

async function refreshHome() {
  const q = await jp.quotaGet();
  document.getElementById("plan-title").textContent = `${plan.name} plan`;
  document.getElementById("plan-line").textContent = plan.unlimited
    ? "Unlimited job finds · auto-apply included"
    : `${plan.dailyFinds} job finds per day · auto-apply not included`;
  const badge = document.getElementById("quota-badge");
  badge.textContent = q.unlimited ? `Unlimited · ${q.used} used today` : `${q.remaining} of ${q.limit} finds left today`;
  badge.className = q.remaining > 0 ? "badge badge-blue" : "badge badge-red";

  settings = await jp.getSettings();
  const keyCount = (settings.aiKeys || []).length || (settings.aiKey ? 1 : 0);
  const row = (ok, label, detail, action) => `
    <div style="display:flex;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid #222">
      <span class="badge ${ok ? "badge-green" : "badge-amber"}" style="min-width:56px;text-align:center">${ok ? "Ready" : "Needed"}</span>
      <div style="flex:1"><div>${esc(label)}</div><div class="card-sub">${esc(detail)}</div></div>
      ${action || ""}
    </div>`;

  let html = row(connected, "JobPilot account", connected ? "Connected" : "Not connected — add URL, email and password",
    connected ? "" : `<button class="btn btn-outline btn-sm" data-act="goto" data-page="settings">Settings</button>`);
  html += row(keyCount > 0, "AI API key", keyCount ? `${keyCount} key${keyCount > 1 ? "s" : ""} saved (auto-switches when one hits its limit)` : "Add at least one key",
    keyCount ? "" : `<button class="btn btn-outline btn-sm" data-act="goto" data-page="settings">Add key</button>`);
  for (const [id, s] of Object.entries(sitesInfo.sites)) {
    const ok = siteReady(id);
    html += row(ok, s.label, s.noLogin ? "Public source — no login needed" : ok ? "Logged in" : "Not logged in — Let's Start will open the login window",
      s.noLogin ? "" : `<button class="btn btn-outline btn-sm" data-act="site-login" data-site="${esc(id)}">${ok ? "Reconnect" : "Log in"}</button>`);
  }
  document.getElementById("checklist").innerHTML = html;
  // Once the account, an AI key and at least one job site are ready there is nothing left to set up.
  const anySite = Object.keys(sitesInfo.sites).some((id) => !sitesInfo.sites[id].noLogin && sitesInfo.state[id]?.loggedIn);
  document.getElementById("checklist-card").style.display = connected && keyCount > 0 && anySite ? "none" : "";
}

function renderSiteCards() {
  const fb = document.getElementById("fb-groups");
  if (fb && document.activeElement !== fb) fb.value = (settings.fbGroups || []).join("\n");
  const el = document.getElementById("site-cards");
  if (!el) return;
  el.innerHTML = Object.entries(sitesInfo.sites).map(([id, s]) => {
    const st = sitesInfo.state[id];
    const text = s.noLogin ? "Public source: no login needed" : st?.loggedIn ? `Logged in · ${new Date(st.at).toLocaleDateString()}` : "Not logged in";
    return `
      <div class="card">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <div>
            <div class="card-title">${esc(s.label)}</div>
            <div class="card-sub">${esc(text)}</div>
          </div>
          ${s.noLogin ? "" : `<button class="btn btn-outline" data-act="site-login" data-site="${esc(id)}">${st?.loggedIn ? "Reconnect" : "Open &amp; Log in"}</button>`}
        </div>
      </div>`;
  }).join("");
}

jp.onLoginClosed(async ({ site, loggedIn }) => {
  await refreshSites();
  refreshHome();
  const w = loginWaiters[site];
  if (w) { delete loginWaiters[site]; w({ loggedIn }); }
});

function openLoginAndWait(site) {
  return new Promise((resolve) => {
    loginWaiters[site] = resolve;
    jp.openLogin(site).then((r) => {
      if (r.error) { delete loginWaiters[site]; resolve({ loggedIn: false }); }
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (a, b) => sleep(a + Math.random() * (b - a));
// Same job, different wording: ignore case, punctuation, bracketed notes and company suffixes.
const norm = (s) => String(s || "").toLowerCase().replace(/\([^)]*\)|\[[^\]]*\]/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
const normCompany = (s) => norm(s).replace(/\b(inc|ltd|llc|limited|pvt|private|corp|corporation|gmbh|co|company)\b/g, "").replace(/\s+/g, " ").trim();
const jobKey = (t, c) => `${norm(t)}|${normCompany(c)}`;
// A job's link, reduced to its stable id so tracking parameters do not make it look new.
function urlKey(u) {
  try {
    const x = new URL(u);
    const li = x.pathname.match(/\/jobs\/view\/(?:[^/]*-)?(\d{6,})/) || [null, x.searchParams.get("currentJobId")];
    if (/linkedin\.com$/i.test(x.hostname) && li[1]) return `u:li:${li[1]}`;
    const jk = x.searchParams.get("jk") || x.searchParams.get("vjk");
    if (/indeed\./i.test(x.hostname) && jk) return `u:in:${jk}`;
    return `u:${x.hostname}${x.pathname}`.replace(/\/+$/, "");
  } catch { return ""; }
}

function log(msg) {
  const el = document.getElementById("run-log");
  if (el.dataset.empty !== "0") { el.textContent = ""; el.dataset.empty = "0"; }
  const line = document.createElement("div");
  line.textContent = `${new Date().toLocaleTimeString()}  ${msg}`;
  el.appendChild(line);
  el.scrollTop = el.scrollHeight;
}

function setRunUi(active) {
  run.active = active;
  document.getElementById("btn-start").disabled = active;
  document.getElementById("btn-stop").style.display = active ? "inline-flex" : "none";
  document.getElementById("run-spinner").style.display = active ? "inline-block" : "none";
}

function failRun(msg) {
  showAlert("home-alert", "error", msg);
  log(`Stopped: ${msg}`);
  run.stop = true;
  run.failed = true;
}

function scoreClass(score, verdict) {
  const v = ["strong", "good", "stretch", "weak"].includes(verdict) ? verdict
    : score >= 80 ? "strong" : score >= 65 ? "good" : score >= 50 ? "stretch" : "weak";
  return `score-${v}`;
}

function renderHomeResults() {
  document.getElementById("home-count").textContent = homeResults.length ? `(${homeResults.length})` : "";
  document.getElementById("home-results").innerHTML = homeResults.map((j, i) => `
    <div class="job-row">
      <div class="job-row-info">
        <div class="job-row-title">${esc(j.title)}</div>
        <div class="job-row-sub">${esc(j.company)}${j.location ? ` · ${esc(j.location)}` : ""} · ${esc(j.siteLabel)}</div>
      </div>
      ${j.score != null ? `<span class="score ${scoreClass(j.score, j.verdict)}">${esc(j.score)}/100</span>` : ""}
      <div class="job-row-actions">
        <button class="btn btn-outline btn-sm" data-act="view-home" data-i="${i}">View job</button>
        <button class="btn btn-primary btn-sm" data-act="details" data-id="${esc(j.id)}">Details</button>
        <button class="btn btn-danger btn-sm" data-act="del-job" data-id="${esc(j.id)}">Delete</button>
      </div>
    </div>`).join("");
}

document.getElementById("btn-stop").addEventListener("click", () => {
  run.stop = true;
  for (const [site, w] of Object.entries(loginWaiters)) { delete loginWaiters[site]; w({ loggedIn: false }); }
  log("Stopping after the current step…");
});

document.getElementById("btn-start").addEventListener("click", startRun);

async function startRun() {
  if (run.active) return;
  clearAlert("home-alert");

  const titleText = document.getElementById("h-titles").value.trim();
  const locText = document.getElementById("h-locations").value.trim();
  const titles = csv(titleText);
  const locations = csv(locText);
  if (!titles.length) { showAlert("home-alert", "warn", "Enter at least one job title to search for."); return; }

  rules = { ...rules, titles: titleText, locations: locText };
  await saveSettings({ rules: normalizeRules(rules) });

  run = { active: true, stop: false, failed: false };
  jp.awake(true);
  homeResults = [];            // "Jobs found" shows this run only; older runs live in Sessions
  renderHomeResults();
  let session = null;
  setRunUi(true);
  document.getElementById("run-log").dataset.empty = "1";
  log("Starting…");

  try {
    // 1. JobPilot account
    const c = await jp.connect();
    if (c.error) { setConnected(false); failRun(`${c.error} Open Settings to fix it.`); return; }
    setConnected(true);

    // 2. AI keys
    settings = await jp.getSettings();
    if (!(settings.aiKeys || []).length && !settings.aiKey) { failRun("Add at least one AI API key in Settings → AI keys."); return; }

    // 3. Daily quota
    let q = await jp.quotaGet();
    if (q.remaining <= 0) { failRun(`Daily limit reached (${q.limit}/${q.limit} finds on the ${plan.name} plan). It resets tomorrow.`); return; }

    // 4. Log in to any job sites that are not connected yet
    await refreshSites();
    for (const [id, s] of Object.entries(sitesInfo.sites)) {
      if (run.stop) break;
      if (siteReady(id)) continue;
      log(`Log in to ${s.label} in the window that opened, then close it. Close it straight away to skip.`);
      const r = await openLoginAndWait(id);
      log(r.loggedIn ? `${s.label} connected.` : `${s.label} skipped.`);
    }
    if (run.stop) return;

    await refreshSites();
    const active = Object.keys(sitesInfo.sites).filter((id) => siteReady(id));
    if (!active.length) { failRun("Connect at least one job site to start."); return; }

    session = {
      id: `s${Date.now().toString(36)}`, startedAt: Date.now(), endedAt: null, status: "running",
      titles: titleText, locations: locText, sites: active.map((id) => sitesInfo.sites[id].label), jobs: [],
    };

    // 5. Jobs already saved in JobPilot (avoid duplicates)
    const existing = await jp.api({ path: "/api/jobs", method: "GET" });
    const seen = new Set([
      ...(await jp.seenGet()),
      ...(existing.ok ? existing.data.jobs || [] : []).map((j) => jobKey(j.title, j.company)),
    ]);

    // 6. Search order
    const perSite = active.map((site) => {
      const list = [];
      const locs = sitesInfo.sites[site].kind === "social" || !locations.length ? [""] : locations; // a post has no fixed city
      for (const t of titles) for (const l of locs) list.push({ site, title: t, loc: l });
      return list;
    });
    // One platform at a time: every keyword on LinkedIn first, then every keyword on the next site.
    const tasks = perSite.flat();

    const warned = new Set();
    const blockedSites = new Set();
    for (const task of tasks) {
      if (run.stop || q.remaining <= 0) break;
      if (blockedSites.has(task.site)) continue;
      const label = sitesInfo.sites[task.site].label;
      // Glassdoor ignores the city in its URL and returns US-wide results, which would waste your daily finds.
      if (task.site === "glassdoor" && task.loc && !/remote/i.test(task.loc)) {
        if (!warned.has(task.loc)) { warned.add(task.loc); log(`Glassdoor can't filter by "${task.loc}" yet — skipping it for that location.`); }
        continue;
      }
      log(`Searching ${label}: "${task.title}"${task.loc ? ` in ${task.loc}` : ""}`);
      await jitter(3000, 6000);
      const res = await jp.search({ site: task.site, query: task.title, location: task.loc, remote: false });
      if (res.error) {
        log(`${label}: ${res.error}`);
        if (/verification|session not found/i.test(res.error)) blockedSites.add(task.site);
        continue;
      }

      // Dedupe against saved jobs AND within this batch (sites repeat sponsored listings).
      const batch = new Set();
      const fresh = (res.jobs || []).filter((j) => {
        const k = jobKey(j.title, j.company);
        const uk = j.url ? urlKey(j.url) : "";
        if (seen.has(k) || batch.has(k) || (uk && seen.has(uk))) return false;
        batch.add(k);
        return true;
      });
      log(`${label}: ${(res.jobs || []).length} found, ${fresh.length} new`);

      for (const job of fresh) {
        if (run.stop || q.remaining <= 0) break;
        const keys = [jobKey(job.title, job.company), job.url ? urlKey(job.url) : ""].filter(Boolean);
        keys.forEach((x) => seen.add(x));
        jp.seenAdd(keys);
        log(`Analyzing: ${job.title}${job.company ? ` — ${job.company}` : ""}`);
        try {
          const a = await analyzeOne(job);
          q = await jp.quotaConsume();
          homeResults.unshift({ ...job, id: a.id, score: a.score, verdict: a.verdict, siteLabel: label });
          session.jobs.push({ id: a.id, title: job.title, company: job.company || "", site: label, url: job.url || "", post: !!job.post, score: a.score, verdict: a.verdict || "" });
          await jp.sessionsUpsert(session);
          renderHomeResults();
          refreshHome();
          log(`Score ${a.score ?? "?"}/100${a.keyCount > 1 ? ` (key ${a.keyNumber}/${a.keyCount})` : ""}`);
        } catch (err) {
          log(`Skipped: ${err.message}`);
          if (err.fatal) { failRun(err.message); break; }
        }
        await jitter(4000, 8000);
      }
    }

    if (!run.stop && session && plan.autoApply && rules.mode === "auto") await autoApplyStep(session);

    if (!run.stop) {
      log(q.remaining <= 0 ? `Done. Daily limit reached (${q.limit}/${q.limit}).` : "Done.");
      showAlert("home-alert", "ok", `Finished. ${homeResults.length} job(s) analyzed. Open Details on any job for the full fit report, or see this run under Sessions.`);
    }
  } catch (err) {
    failRun(`Unexpected error: ${err.message}`);
  } finally {
    if (session && session.jobs.length) {
      session.status = run.failed ? "failed" : run.stop ? "stopped" : "done";
      session.endedAt = Date.now();
      await jp.sessionsUpsert(session);
    }
    setRunUi(false);
    jp.awake(false);
    refreshHome();
  }
}

const REVIEW_BAND = 20;   // scores within 20 below the minimum are "needs my review", lower ones are ignored

// Automatic step after a run: apply to this run's good jobs, one at a time, with pauses.
// It only submits forms that are complete with no agreement or captcha; anything else is left for the user.
async function autoApplyStep(session) {
  const excluded = String(rules.exclude || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const minScore = Number(rules.score || 70), maxDay = Math.max(1, Number(rules.maxday || 10));
  const todo = session.jobs
    .filter((j) => j.url && !j.post && (j.score ?? 0) >= minScore && !excluded.some((x) => j.company.toLowerCase().includes(x)))
    .sort((a, b) => b.score - a.score);
  const review = session.jobs.filter((j) => (j.score ?? 0) >= minScore - REVIEW_BAND && (j.score ?? 0) < minScore);
  const posts = session.jobs.filter((j) => j.post && (j.score ?? 0) >= minScore);
  if (posts.length) log(`${posts.length} good hiring post(s) have no application form. Open them on the Dashboard and contact the poster yourself.`);
  if (review.length) log(`${review.length} job(s) are close but not sure — left for your review (Dashboard → Needs my review).`);
  if (!todo.length) { log("Auto-apply: no job reached your minimum score."); return; }
  log(`Auto-apply: ${todo.length} job(s) at ${minScore}+ . Up to ${maxDay} submissions.`);
  let sent = 0, left = [];
  for (const j of todo) {
    if (run.stop || sent >= maxDay) break;
    log(`Applying: ${j.title}${j.company ? ` — ${j.company}` : ""}`);
    const rep = await runApplyFor(j.id, { auto: true });
    if (rep.error) { log(`Skipped: ${rep.error}`); left.push(j); if (/Daily limit|Free plan/i.test(rep.error)) break; continue; }
    if (rep.submitted) { sent++; log("Submitted."); }
    else { left.push(j); log(`Left for you: ${rep.note || "form not complete"}`); }
    if (/Daily limit/i.test(rep.note || "")) break;
    await jitter(20000, 40000);
  }
  renderDashboard();
  renderReport();
  showAlert("home-alert", "ok", `Auto-apply done: ${sent} submitted, ${left.length} need you. Open Dashboard and press Apply on those.`);
}

// ── Login buttons are rendered in renderSiteCards() ────────────

// ── Settings ───────────────────────────────────────────────────
// Only send the keys being changed; the main process validates and ignores anything else.
async function saveSettings(partial) {
  const ok = await jp.saveSettings(partial);
  if (ok) settings = await jp.getSettings(); // re-read: secrets come back masked, never as typed
  return ok;
}

function loadSettingsForm() {
  document.getElementById("set-url").value      = settings.jpUrl      || "";
  document.getElementById("set-email").value    = settings.jpEmail    || "";
  // The saved password never comes back to the page; empty means "keep the saved one".
  const pw = document.getElementById("set-password");
  pw.value = "";
  pw.placeholder = settings.hasJpPassword ? "Saved. Leave empty to keep it." : "••••••••••";
}

// ── Leads: people who posted that they need a developer, a website or an app ──
// Read-only search. A pitch is only a draft: the person reviews it and sends it themselves.
let leadsCache = [];
let leadRun = { active: false, stop: false };
const LEAD_LABEL = { reddit: "Reddit", x: "X", facebook: "Facebook" };
const LEAD_STATUSES = ["new", "pitched", "replied", "won", "skipped"];

function ldLog(msg) {
  const el = document.getElementById("ld-log");
  el.textContent = `${el.textContent ? el.textContent + "\n" : ""}${new Date().toLocaleTimeString()}  ${msg}`.split("\n").slice(-12).join("\n");
}

async function loadLeads() {
  const kw = document.getElementById("ld-keywords");
  const offer = document.getElementById("ld-offer");
  if (!kw.value) kw.value = settings.leadKeywords || "";
  if (!offer.value) offer.value = settings.leadOffer || "";
  leadsCache = await jp.leadsList();
  renderLeads();
}

function renderLeads() {
  const filter = document.getElementById("ld-filter").value;
  const shown = leadsCache.filter((l) => filter === "all" ? true : filter === "open" ? l.status === "new" || l.status === "pitched" || l.status === "replied" : l.status === filter);
  document.getElementById("ld-count").textContent = `${shown.length} of ${leadsCache.length}`;
  const el = document.getElementById("ld-list");
  if (!shown.length) {
    el.innerHTML = `<div class="card-sub">${leadsCache.length ? "Nothing in this view." : "No leads yet. Enter what you build above and press Find leads."}</div>`;
    return;
  }
  el.innerHTML = shown.map((l) => {
    const meta = [l.budget ? `Budget: ${esc(l.budget)}` : "", (l.emails || []).length ? `Email in post: ${esc(l.emails.join(", "))}` : ""].filter(Boolean).join(" · ");
    return `
    <div class="card" data-lead="${esc(l.id)}">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <span class="badge badge-blue">${esc(LEAD_LABEL[l.source] || l.source)}</span>
        <div class="card-title" style="flex:1;min-width:200px">${esc(l.title)}</div>
        <select data-lead-status="${esc(l.id)}">${LEAD_STATUSES.map((s) => `<option value="${s}" ${s === l.status ? "selected" : ""}>${s[0].toUpperCase() + s.slice(1)}</option>`).join("")}</select>
      </div>
      <div class="card-sub">${esc(l.author || "")}${l.author && meta ? " · " : ""}${meta}</div>
      <details style="margin:6px 0"><summary class="card-sub" style="cursor:pointer">Read the post</summary><div style="white-space:pre-wrap;font-size:13px;margin-top:6px">${esc(l.text)}</div></details>
      ${l.pitch ? `
        <textarea id="lp-${esc(l.id)}" spellcheck="false" style="min-height:130px;margin-top:6px">${esc(l.pitch)}</textarea>
        <div style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap">
          <button class="btn btn-primary btn-sm" data-act="lead-copy" data-id="${esc(l.id)}">Copy pitch</button>
          <button class="btn btn-outline btn-sm" data-act="lead-save" data-id="${esc(l.id)}">Save my edits</button>
          <button class="btn btn-outline btn-sm" data-act="lead-pitch" data-id="${esc(l.id)}">Write again</button>
        </div>` : ""}
      <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
        <button class="btn btn-outline btn-sm" data-act="lead-open" data-id="${esc(l.id)}">Open post</button>
        ${l.pitch ? "" : `<button class="btn btn-primary btn-sm" data-act="lead-pitch" data-id="${esc(l.id)}">Draft pitch</button>`}
        <button class="btn btn-danger btn-sm" data-act="lead-del" data-id="${esc(l.id)}">Remove</button>
      </div>
    </div>`;
  }).join("");
}

document.getElementById("ld-filter").addEventListener("change", renderLeads);
document.getElementById("ld-list").addEventListener("change", async (e) => {
  const sel = e.target.closest("[data-lead-status]");
  if (!sel) return;
  const lead = leadsCache.find((l) => l.id === sel.dataset.leadStatus);
  if (lead && (await jp.leadsUpdate(lead.id, { status: sel.value }))) { lead.status = sel.value; renderLeads(); }
});

async function findLeads() {
  if (leadRun.active) return;
  clearAlert("ld-alert");
  const keywords = csv(document.getElementById("ld-keywords").value).slice(0, 8);
  const offer = document.getElementById("ld-offer").value.trim().slice(0, 600);
  const sources = Object.keys(LEAD_LABEL).filter((s) => document.getElementById(`ld-src-${s}`).checked);
  if (!keywords.length) return showAlert("ld-alert", "warn", "Enter at least one thing you build, for example: website, react app.");
  if (!sources.length) return showAlert("ld-alert", "warn", "Pick at least one source.");
  await saveSettings({ leadKeywords: keywords.join(", "), leadOffer: offer });

  leadRun = { active: true, stop: false };
  jp.awake(true);
  document.getElementById("btn-find-leads").disabled = true;
  document.getElementById("btn-stop-leads").style.display = "";
  document.getElementById("ld-log").textContent = "";
  let added = 0;
  const blocked = new Set();
  try {
    for (const source of sources) {        // one platform at a time, like the job search
      for (const kw of keywords) {
        if (leadRun.stop) break;
        if (blocked.has(source)) break;
        ldLog(`${LEAD_LABEL[source]}: "${kw}"…`);
        await jitter(2000, 4000);
        const r = await jp.leadsSearchOne(source, kw);
        if (r.error) {
          ldLog(`${LEAD_LABEL[source]}: ${r.error}`);
          if (r.needLogin || /session not found|verification/i.test(r.error)) blocked.add(source);
          continue;
        }
        added += r.added;
        ldLog(`${LEAD_LABEL[source]} "${kw}": ${r.found} matching, ${r.added} new`);
        leadsCache = await jp.leadsList();
        renderLeads();
      }
    }
    showAlert("ld-alert", added ? "ok" : "info", leadRun.stop ? `Stopped. ${added} new lead(s) so far.` : added ? `Done. ${added} new lead(s). Open a post, then press Draft pitch.` : "Done. No new leads this time. Try other words, or another source.");
  } catch (err) {
    showAlert("ld-alert", "error", `Unexpected error: ${err.message}`);
  } finally {
    leadRun.active = false;
    jp.awake(false);
    document.getElementById("btn-find-leads").disabled = false;
    document.getElementById("btn-stop-leads").style.display = "none";
  }
}
document.getElementById("btn-find-leads").addEventListener("click", findLeads);
document.getElementById("btn-stop-leads").addEventListener("click", () => { leadRun.stop = true; });

async function draftPitch(id, btn) {
  const lead = leadsCache.find((l) => l.id === id);
  if (!lead) return;
  clearAlert("ld-alert");
  if (!connected) return showAlert("ld-alert", "warn", "Connect to JobPilot first (Settings), and save your profile.");
  btn.disabled = true;
  btn.textContent = "Writing…";
  const r = await jp.api({
    path: "/api/leads/pitch", method: "POST", ai: true,
    body: { post: lead.text.slice(0, 6000), source: LEAD_LABEL[lead.source] || lead.source, author: lead.author || "", offer: document.getElementById("ld-offer").value.trim().slice(0, 600) },
  });
  if (!r.ok) {
    showAlert("ld-alert", "error", r.data?.error || `Request failed (HTTP ${r.status}).`);
  } else if (await jp.leadsUpdate(id, { pitch: r.data.pitch })) {
    lead.pitch = r.data.pitch;
  }
  renderLeads();
}

async function copyPitch(id, btn) {
  const lead = leadsCache.find((l) => l.id === id);
  const text = document.getElementById(`lp-${id}`)?.value || lead?.pitch || "";
  if (!text) return;
  try { await navigator.clipboard.writeText(text); } catch { return showAlert("ld-alert", "error", "Could not copy. Select the text and copy it by hand."); }
  btn.textContent = "Copied";
  if (lead && lead.status === "new" && (await jp.leadsUpdate(id, { status: "pitched", pitch: text }))) { lead.status = "pitched"; lead.pitch = text; setTimeout(renderLeads, 900); }
}

async function savePitch(id, btn) {
  const lead = leadsCache.find((l) => l.id === id);
  const text = document.getElementById(`lp-${id}`)?.value || "";
  if (lead && (await jp.leadsUpdate(id, { pitch: text.slice(0, 3000) }))) { lead.pitch = text.slice(0, 3000); btn.textContent = "Saved"; }
}

async function removeLead(id) {
  if (!confirm("Remove this lead?")) return;
  if (await jp.leadsRemove(id)) { leadsCache = leadsCache.filter((l) => l.id !== id); renderLeads(); }
}

const FB_GROUP_RE =/^https?:\/\/(?:www\.|m\.|web\.)?facebook\.com\/groups\/[A-Za-z0-9._-]{1,100}\/?(?:[?#].*)?$/i;
document.getElementById("btn-save-groups").addEventListener("click", async () => {
  const lines = document.getElementById("fb-groups").value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const bad = lines.find((l) => !FB_GROUP_RE.test(l));
  if (bad) return showAlert("fb-groups-alert", "error", `This is not a Facebook group link: ${bad}`);
  if (lines.length > 20) return showAlert("fb-groups-alert", "error", "Up to 20 groups.");
  if (!(await saveSettings({ fbGroups: lines }))) return showAlert("fb-groups-alert", "error", "Could not save the groups.");
  showAlert("fb-groups-alert", "ok", lines.length ? `Saved ${lines.length} group(s).` : "Saved. With no groups, Facebook post search is used instead.");
});

document.getElementById("btn-save-settings").addEventListener("click", async () => {
  const jpUrl      = document.getElementById("set-url").value.trim().replace(/\/$/, "");
  const jpEmail    = document.getElementById("set-email").value.trim();
  const jpPassword = document.getElementById("set-password").value;

  if (!(await saveSettings({ jpUrl, jpEmail, jpPassword }))) {
    showAlert("settings-alert", "error", "Could not save settings.");
    return;
  }
  const ok = await connectJp();
  if (ok) showAlert("settings-alert", "ok", "Connected to JobPilot.");
  else    showAlert("settings-alert", "error", "Could not connect. Check URL and credentials.");
  refreshHome();
});

document.getElementById("btn-register").addEventListener("click", async () => {
  const jpUrl      = document.getElementById("set-url").value.trim().replace(/\/$/, "");
  const jpEmail    = document.getElementById("set-email").value.trim();
  const jpPassword = document.getElementById("set-password").value;
  if (!(await saveSettings({ jpUrl, jpEmail, jpPassword }))) {
    showAlert("settings-alert", "error", "Could not save settings.");
    return;
  }
  const r = await jp.register();
  setConnected(!r.error);
  if (r.error) showAlert("settings-alert", "error", r.error);
  else {
    showAlert("settings-alert", "ok", "Account created and connected. Next: add your AI key below, then save your CV in My Profile.");
    showPage("profile");
  }
  refreshHome();
});

async function connectJp() {
  const r = await jp.connect();
  setConnected(!r.error);
  return !r.error;
}

function setConnected(v) {
  connected = v;
  updateConnectionBadge(v);
  if (searchResults.length) renderResults();
  // The plan depends on who just logged in, so re-read it after every connect attempt.
  jp.planGet().then((p) => { plan = p; loadRulesForm(); refreshHome(); });
}

function updateConnectionBadge(state) {
  const badge = document.getElementById("jp-url-badge");
  if (state === true)  { badge.className = "badge badge-green"; badge.textContent = "Connected"; }
  else if (state === false) { badge.className = "badge badge-red"; badge.textContent = "Not connected"; }
  else { badge.className = "badge badge-amber"; badge.textContent = "Not connected"; }
}

// ── AI keys ────────────────────────────────────────────────────
function loadAiForm() {
  const provider = settings.aiProvider || "anthropic";
  document.getElementById("set-ai-provider").value = provider;
  fillModelPicker(provider, settings.aiModel);
  const keys = (settings.aiKeys || []).length ? settings.aiKeys : settings.aiKey ? [settings.aiKey] : [];
  document.getElementById("set-ai-keys").value = keys.join("\n");
}

// The dropdown lists the recommended models; "Other" reveals a text box for any model ID.
function fillModelPicker(provider, current) {
  const pick = document.getElementById("set-ai-model-pick");
  const custom = document.getElementById("set-ai-model");
  const list = MODEL_OPTIONS[provider] || [];
  pick.innerHTML = list.map((m) => `<option value="${esc(m.id)}">${esc(m.label)}</option>`).join("") +
    `<option value="${OTHER_MODEL}">Other… (type a model ID)</option>`;
  const known = current && list.some((m) => m.id === current);
  if (!current || known) {
    pick.value = current || list[0]?.id || OTHER_MODEL;
    custom.value = pick.value === OTHER_MODEL ? "" : pick.value;
  } else {
    pick.value = OTHER_MODEL;
    custom.value = current;
  }
  custom.style.display = pick.value === OTHER_MODEL ? "" : "none";
}

document.getElementById("set-ai-model-pick").addEventListener("change", (e) => {
  const custom = document.getElementById("set-ai-model");
  if (e.target.value === OTHER_MODEL) { custom.style.display = ""; custom.value = ""; custom.focus(); }
  else { custom.style.display = "none"; custom.value = e.target.value; }
});

document.getElementById("set-ai-provider").addEventListener("change", (e) => {
  fillModelPicker(e.target.value, "");
});

document.getElementById("btn-save-ai").addEventListener("click", async () => {
  const aiProvider = document.getElementById("set-ai-provider").value;
  const aiModel = document.getElementById("set-ai-model").value.trim();
  const aiKeys = [...new Set(document.getElementById("set-ai-keys").value.split("\n").map((k) => k.trim()).filter(Boolean))];

  if (!aiModel) { showAlert("ai-alert", "error", "Choose a model, or type a model ID under Other."); return; }
  if (!/^[\w.:/-]+$/.test(aiModel)) { showAlert("ai-alert", "error", "Enter a valid model name."); return; }
  if (!aiKeys.length) { showAlert("ai-alert", "error", "Add at least one API key."); return; }
  if (aiKeys.length > 20) { showAlert("ai-alert", "error", "You can save up to 20 keys."); return; }
  if (aiKeys.some((k) => k.length < 8 || k.length > 400)) { showAlert("ai-alert", "error", "One of the keys looks invalid."); return; }

  if (await saveSettings({ aiProvider, aiModel, aiKeys })) {
    showAlert("ai-alert", "ok", `${aiKeys.length} key${aiKeys.length > 1 ? "s" : ""} saved. JobPilot switches to the next key automatically when one hits its limit.`);
    refreshHome();
  } else {
    showAlert("ai-alert", "error", "Could not save the AI settings.");
  }
});

// ── Rules ──────────────────────────────────────────────────────
function normalizeRules(r) {
  const score = parseInt(r.score, 10);
  const maxday = parseInt(r.maxday, 10);
  return {
    score:     Number.isFinite(score) ? Math.min(100, Math.max(0, score)) : 70,
    maxday:    Number.isFinite(maxday) ? Math.max(0, maxday) : 10,
    titles:    String(r.titles || ""),
    locations: String(r.locations || ""),
    exclude:   String(r.exclude || ""),
    mode:      plan.autoApply && ["off", "fill", "auto"].includes(r.mode) ? r.mode : "off",
  };
}

function loadRulesForm() {
  document.getElementById("rule-score").value     = rules.score    || "70";
  document.getElementById("rule-titles").value    = rules.titles   || "";
  document.getElementById("rule-locations").value = rules.locations|| "";
  document.getElementById("rule-exclude").value   = rules.exclude  || "";
  document.getElementById("rule-maxday").value    = rules.maxday   || "10";
  const mode = document.getElementById("rule-mode");
  mode.value = plan.autoApply ? (rules.mode || "off") : "off";
  mode.disabled = !plan.autoApply;
  document.getElementById("rule-plan-note").textContent = plan.autoApply ? "" : "Auto-apply is not available on the Free plan.";
}

document.getElementById("btn-save-rules").addEventListener("click", async () => {
  const next = normalizeRules({
    score:     document.getElementById("rule-score").value,
    titles:    document.getElementById("rule-titles").value.trim(),
    locations: document.getElementById("rule-locations").value.trim(),
    exclude:   document.getElementById("rule-exclude").value.trim(),
    maxday:    document.getElementById("rule-maxday").value,
    mode:      document.getElementById("rule-mode").value,
  });
  if (await saveSettings({ rules: next })) {
    rules = next;
    loadHomeForm();
    showAlert("rules-alert", "ok", "Rules saved.");
  } else {
    showAlert("rules-alert", "error", "Could not save the rules.");
  }
});

// ── Helpers ────────────────────────────────────────────────────
function esc(str) {
  return String(str ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

// ── Job details, delete, dashboard, sessions ───────────────────
const VERDICT_FILTER = (s) => (s >= 80 ? "strong" : s >= 65 ? "good" : s >= 45 ? "stretch" : "weak");
let dashJobs = [];
let sessionsCache = [];
const STATUSES = ["saved", "applied", "interview", "offer", "rejected"];
const STATUS_BADGE = { saved: "badge-blue", applied: "badge-amber", interview: "badge-green", offer: "badge-green", rejected: "badge-red" };

const fmtDate = (t) => new Date(t).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function closeDetail() { document.getElementById("detail-overlay").classList.remove("show"); }
document.getElementById("detail-overlay").addEventListener("click", (e) => { if (e.target.id === "detail-overlay") closeDetail(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDetail(); });

// Where the score comes from. Older jobs were scored before the breakdown existed and have none.
const BREAKDOWN_PARTS = [["skills", "Required skills", 40], ["experience", "Experience & seniority", 25], ["domain", "Domain", 15], ["other", "Nice-to-haves & other", 20]];
function breakdownHtml(b) {
  if (!b) return "";
  return `<h4>Score breakdown</h4>` + BREAKDOWN_PARTS.map(([k, label, max]) => {
    const v = Math.max(0, Math.min(max, Number(b[k]) || 0));
    const pct = Math.round((v / max) * 100);
    const color = pct >= 70 ? "#4ade80" : pct >= 40 ? "#60a5fa" : "#f87171";
    return `<div style="display:flex;align-items:center;gap:10px;margin:5px 0;font-size:12px">
      <div style="width:170px;color:#aaa">${esc(label)}</div>
      <div style="flex:1;height:8px;background:#222;border-radius:4px;overflow:hidden"><div style="width:${pct}%;height:100%;background:${color}"></div></div>
      <div style="width:48px;text-align:right">${v}/${max}</div></div>`;
  }).join("");
}

async function showJobDetail(id) {
  const box = document.getElementById("detail-modal");
  document.getElementById("detail-overlay").classList.add("show");
  box.innerHTML = `<div class="card-sub">Loading…</div>`;
  const r = await jp.api({ path: `/api/jobs/${encodeURIComponent(id)}`, method: "GET" });
  if (!r.ok) {
    box.innerHTML = `<div class="alert alert-error">${esc(r.data?.error || "Could not load this job.")}</div>
      <button class="btn btn-outline" data-act="close-detail" style="margin-top:10px">Close</button>`;
    return;
  }
  const j = r.data.job, f = j.fit || {};
  const list = (arr, fn) => (arr || []).length ? `<ul style="padding:0;margin:0">${arr.map(fn).join("")}</ul>` : `<div class="card-sub">None.</div>`;
  const chips = (arr) => (arr || []).length ? arr.map((k) => `<span class="chip">${esc(k)}</span>`).join("") : `<span class="card-sub">None.</span>`;
  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start">
      <div><h3>${esc(j.title)}</h3><div class="card-sub">${esc(j.company)} · saved ${esc(fmtDate(j.createdAt))}</div></div>
      <span class="score ${scoreClass(f.score, f.verdict)}">${esc(f.score ?? "?")}/100</span>
    </div>
    <p style="font-size:13px;line-height:1.6;color:#ccc">${esc(f.summary || "")}</p>
    ${breakdownHtml(f.breakdown)}
    <h4>Strengths</h4>${list(f.strengths, (s) => `<li><b>${esc(s.point)}</b><br><span class="card-sub">${esc(s.evidence)}</span></li>`)}
    <h4>Gaps</h4>${list(f.gaps, (g) => `<li><b>${esc(g.requirement)}</b> <span class="badge ${g.severity === "critical" ? "badge-red" : "badge-amber"}">${esc(g.severity)}</span><br><span class="card-sub">${esc(g.advice)}</span></li>`)}
    <h4>Keywords matched</h4>${chips(f.keywordsMatched)}
    <h4>Keywords missing</h4>${chips(f.keywordsMissing)}
    <h4>Application status</h4>
    <select id="detail-status" data-id="${esc(j.id)}" style="width:auto">
      ${STATUSES.map((s) => `<option value="${s}"${s === j.status ? " selected" : ""}>${s}</option>`).join("")}
    </select>
    <h4>Gmail</h4>
    <button class="btn btn-outline btn-sm" data-act="gmail-check" data-id="${esc(j.id)}">Check Gmail for replies</button>
    <div id="detail-gmail" style="margin-top:8px"></div>
    <div style="display:flex;gap:8px;margin-top:16px">
      ${j.url && plan.autoApply ? `<button class="btn btn-primary btn-sm" data-act="apply-job" data-id="${esc(j.id)}">Apply</button>` : ""}
      ${j.url ? `<button class="btn btn-outline btn-sm" id="detail-open-url">View job posting</button>` : ""}
      <button class="btn btn-danger btn-sm" data-act="del-job" data-id="${esc(j.id)}">Delete job</button>
      <button class="btn btn-outline btn-sm" data-act="close-detail">Close</button>
    </div>`;
  document.getElementById("detail-open-url")?.addEventListener("click", () => openExternal(j.url));
}

async function forgetJobLocally(id) {
  homeResults = homeResults.filter((j) => j.id !== id);
  dashJobs = dashJobs.filter((j) => j.id !== id);
  renderHomeResults();
  for (const s of await jp.sessionsList()) {
    if (s.jobs.some((j) => j.id === id)) await jp.sessionsUpsert({ ...s, jobs: s.jobs.filter((j) => j.id !== id) });
  }
}

async function deleteJob(id) {
  const r = await jp.api({ path: `/api/jobs/${encodeURIComponent(id)}`, method: "DELETE" });
  if (r.ok || r.status === 404) { await forgetJobLocally(id); return true; }
  return false;
}

async function deleteJobWithConfirm(id) {
  if (!confirm("Delete this job and its fit report? This cannot be undone.")) return;
  if (await deleteJob(id)) {
    closeDetail();
    renderDashboard();
    if (document.getElementById("page-sessions").classList.contains("active")) loadSessions();
  } else {
    alert("Could not delete the job. Check your connection and try again.");
  }
}

async function loadDashboard() {
  const r = await jp.api({ path: "/api/jobs", method: "GET" });
  if (!r.ok) {
    document.getElementById("dash-list").innerHTML = "";
    showAlert("dash-alert", "error", r.data?.error || "Connect to JobPilot in Settings first.");
    return;
  }
  clearAlert("dash-alert");
  dashJobs = r.data.jobs || [];
  renderDashboard();
  renderReport();
}

// ── Today's report ─────────────────────────────────────────────
async function renderReport() {
  const box = document.getElementById("dash-report");
  const [sessions, log] = await Promise.all([jp.sessionsList(), jp.applyLogList()]);
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const since = start.getTime();
  const runs = sessions.filter((s) => s.startedAt >= since);
  const found = runs.flatMap((s) => s.jobs || []);
  const min = Number(rules.score || 70);
  const bySite = {};
  for (const j of found) bySite[j.site || "Other"] = (bySite[j.site || "Other"] || 0) + 1;
  const today = log.filter((e) => e.ts >= since);
  const done = today.filter((e) => e.result === "submitted");
  const left = today.filter((e) => e.result === "left");
  const failed = today.filter((e) => e.result === "error");
  const handled = new Set(today.map((e) => e.jobId));
  const review = found.filter((j) => (j.score ?? 0) >= min - REVIEW_BAND && (j.score ?? 0) < min);
  const skipped = found.filter((j) => (j.score ?? 0) < min - REVIEW_BAND);
  const waiting = found.filter((j) => (j.score ?? 0) >= min && !handled.has(j.id));
  const time = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const stat = (n, l) => `<div class="stat"><div class="stat-n">${esc(n)}</div><div class="stat-l">${esc(l)}</div></div>`;
  const list = (arr, f) => arr.length ? `<ul style="margin:6px 0 0 18px;padding:0">${arr.map(f).join("")}</ul>` : `<div class="card-sub">Nothing.</div>`;
  const row = (e) => `<li>${esc(e.title || "(job)")}${e.company ? ` — ${esc(e.company)}` : ""} <span class="card-sub">${esc(time(e.ts))}${e.host ? ` · ${esc(e.host)}` : ""}${e.note ? ` · ${esc(e.note)}` : ""}</span></li>`;
  box.innerHTML = `
    <div class="card-title">Today — ${esc(new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" }))}</div>
    <div class="stats" style="margin-top:8px">
      ${stat(runs.length, "Runs")}${stat(found.length, "Jobs found")}${stat(done.length, "Applied")}
      ${stat(left.length + waiting.length, "Need you")}${stat(review.length, "To review")}${stat(skipped.length, "Skipped (not a fit)")}
    </div>
    <div class="card-sub">Found by site: ${Object.keys(bySite).length ? Object.entries(bySite).map(([k, v]) => `${esc(k)} ${v}`).join(" · ") : "none yet"}</div>
    <h4>Applied today</h4>${list(done, row)}
    <h4>Tried but needs you</h4>${list(left, row)}
    ${failed.length ? `<h4>Failed</h4>${list(failed, row)}` : ""}
    <h4>Good match, not applied yet</h4>${list(waiting, (j) => `<li>${esc(j.title)} — ${esc(j.company)} <span class="card-sub">${esc(j.score)}/100 · ${esc(j.site || "")}</span></li>`)}
    <h4>Close but not sure — review these</h4>${list(review, (j) => `<li>${esc(j.title)} — ${esc(j.company)} <span class="card-sub">${esc(j.score)}/100 · ${esc(j.site || "")}</span></li>`)}`;
}

// Jobs that pass both dropdowns (match quality and application status).
function dashShown() {
  const f = document.getElementById("dash-filter").value;
  const st = document.getElementById("dash-status").value;
  const min = Number(rules.score || 70);
  const inReview = (j) => (j.status || "saved") === "saved" && (j.score ?? 0) >= min - REVIEW_BAND && (j.score ?? 0) < min;
  const statusOk = (j) => st === "all" || (st === "review" ? inReview(j) : (j.status || "saved") === st);
  return dashJobs.filter((j) => (f === "all" || VERDICT_FILTER(j.score) === f) && statusOk(j));
}

function renderDashboard() {
  const jobs = dashJobs;
  const avg = jobs.length ? Math.round(jobs.reduce((a, j) => a + (j.score || 0), 0) / jobs.length) : 0;
  const strong = jobs.filter((j) => j.score >= 80).length;
  const applied = jobs.filter((j) => j.status && j.status !== "saved").length;
  const stat = (n, l) => `<div class="stat"><div class="stat-n">${esc(n)}</div><div class="stat-l">${esc(l)}</div></div>`;
  document.getElementById("dash-stats").innerHTML =
    stat(jobs.length, "Jobs analyzed") + stat(avg, "Average score") + stat(strong, "Strong matches (80+)") + stat(applied, "Applied so far");

  const shown = dashShown();
  document.getElementById("dash-list").innerHTML = shown.length ? shown.map((j) => `
    <div class="job-row">
      <div class="job-row-info">
        <div class="job-row-title">${esc(j.title)}</div>
        <div class="job-row-sub">${esc(j.company)} · ${esc(fmtDate(j.createdAt))}</div>
      </div>
      <span class="badge ${STATUS_BADGE[j.status] || "badge-blue"}">${esc(j.status || "saved")}</span>
      <span class="score ${scoreClass(j.score, j.verdict)}">${esc(j.score)}/100</span>
      <div class="job-row-actions">
        ${(j.status || "saved") === "saved" && plan.autoApply ? `<button class="btn btn-primary btn-sm" data-act="apply-job" data-id="${esc(j.id)}">Apply</button>` : ""}
        ${(j.status || "saved") === "saved" ? `<button class="btn btn-outline btn-sm" data-act="mark-applied" data-id="${esc(j.id)}">Mark applied</button>` : ""}
        <button class="btn btn-primary btn-sm" data-act="details" data-id="${esc(j.id)}">Details</button>
        <button class="btn btn-danger btn-sm" data-act="del-job" data-id="${esc(j.id)}">Delete</button>
      </div>
    </div>`).join("") : `<div class="card-sub">${jobs.length ? "No jobs match this filter." : "No jobs yet. Press Let's Start on Home."}</div>`;
}

document.getElementById("dash-filter").addEventListener("change", renderDashboard);

document.getElementById("btn-clear-seen").addEventListener("click", async () => {
  if (!confirm("Forget all remembered jobs? Old jobs may be found and analyzed again.")) return;
  await jp.seenClear();
  showAlert("seen-alert", "ok", "Done. Previously found jobs can show up again.");
});

document.getElementById("h-auto").addEventListener("change", async (e) => {
  const next = normalizeRules({ ...rules, mode: e.target.checked ? "auto" : "off" });
  if (await saveSettings({ rules: next })) { rules = next; loadRulesForm(); }
  else { e.target.checked = !e.target.checked; showAlert("home-alert", "error", "Could not save this setting."); }
});

// ── Assisted apply ─────────────────────────────────────────────
const AP_FIELDS = { sponsorship: "ap-sponsorship", workAuth: "ap-workauth", relocate: "ap-relocate" };

async function loadApplyDetails() {
  const a = await jp.applyProfileGet();
  for (const [k, id] of Object.entries(AP_FIELDS)) document.getElementById(id).value = a[k] || "";
}

document.getElementById("btn-save-apply").addEventListener("click", async () => {
  const a = {};
  for (const [k, id] of Object.entries(AP_FIELDS)) a[k] = document.getElementById(id).value.trim();
  await jp.applyProfileSet(a);
  showAlert("apply-alert", "ok", "Apply Details saved.");
});
loadApplyDetails();

function applyModal(html) {
  document.getElementById("detail-overlay").classList.add("show");
  document.getElementById("detail-modal").innerHTML = html;
}

async function runApplyFor(id, opts) {
  const rep = await runApplyForInner(id, opts);
  const first = (rep.remaining || [])[0];
  await jp.applyLogAdd({
    jobId: id, title: rep.job?.title || "", company: rep.job?.company || "", host: rep.host || "", auto: opts.auto === true,
    result: rep.error ? "error" : rep.submitted ? "submitted" : "left",
    note: rep.error || (rep.submitted ? "" : first ? `${first.label} — ${first.why}` : rep.note || ""),
  });
  return rep;
}

async function runApplyForInner(id, opts) {
  // Shared by the Apply button (auto:false) and the automatic step after Let's Start (auto:true).
  const [jr, pr] = await Promise.all([
    jp.api({ path: `/api/jobs/${encodeURIComponent(id)}`, method: "GET" }),
    jp.api({ path: "/api/profile", method: "GET" }),
  ]);
  const j = jr.data?.job, structured = pr.data?.profile?.structured;
  if (!jr.ok || !j) return { error: jr.data?.error || "Could not load the job." };
  if (!j.url) return { error: "This job has no link to apply on." };
  if (!pr.ok || !structured) return { error: "Save your profile first (My Profile)." };
  const t = await jp.api({ path: `/api/jobs/${encodeURIComponent(id)}/tailor`, method: "POST", body: {}, ai: true });
  const coverLetter = t.ok ? (t.data?.tailor?.coverLetter?.body || "") : "";
  const tailoredCv = t.ok ? t.data?.tailor?.tailoredCv : null;
  const rep = await jp.applyRun({ url: j.url, structured, coverLetter, tailoredCv, jobId: id, auto: opts.auto === true });
  if (!rep.error && rep.submitted) {
    const ok = (await jp.api({ path: `/api/jobs/${encodeURIComponent(id)}`, method: "PATCH", body: { status: "applied" } })).ok;
    if (ok) { const row = dashJobs.find((x) => x.id === id); if (row) row.status = "applied"; }
  }
  return { ...rep, job: j };
}

async function applyToJob(id) {
  if (!plan.autoApply) { alert("Applying from JobPilot is not available on the Free plan."); return; }
  applyModal(`<div class="card-sub">Filling the application form… it opens in a separate window.</div>`);
  const rep = await runApplyFor(id, { auto: false });
  const fail = (m) => applyModal(`<div class="alert alert-error">${esc(m)}</div><button class="btn btn-outline" data-act="close-detail" style="margin-top:10px">Close</button>`);
  if (rep.error) return fail(rep.error);
  const j = rep.job;
  renderDashboard();
  renderReport();

  const li = (arr, f) => arr.length ? `<ul style="margin:6px 0 0 18px;padding:0">${arr.map(f).join("")}</ul>` : `<div class="card-sub">Nothing.</div>`;
  applyModal(`
    <h3>${esc(j.title)} · ${esc(j.company)}</h3>
    <div class="alert ${"alert-info"}">${esc(rep.submitted ? "Submitted and saved as applied." : rep.note || "Form filled. Review it and press Submit yourself.")}</div>
    ${rep.captcha === "visible" ? `<div class="alert alert-error">A captcha is on the form. Only you can complete it.</div>` : ""}
    <h4>Filled for you</h4>${li(rep.filled || [], (f) => `<li>${esc(f.label)} <span class="card-sub">→ ${esc(f.as)}</span></li>`)}
    <h4>Still needs you</h4>${li(rep.remaining || [], (f) => `<li>${esc(f.label)} <span class="card-sub">— ${esc(f.why)}</span></li>`)}
    <div style="display:flex;gap:8px;margin-top:16px">
      ${rep.submitted ? "" : `<button class="btn btn-primary btn-sm" data-act="mark-applied-close" data-id="${esc(id)}">I submitted it — mark applied</button>`}
      <button class="btn btn-outline btn-sm" data-act="close-detail">Close</button>
    </div>`);
}
document.getElementById("dash-status").addEventListener("change", renderDashboard);
document.getElementById("dash-refresh").addEventListener("click", loadDashboard);
document.getElementById("dash-del-shown").addEventListener("click", async () => {
  const shown = dashShown();
  if (!shown.length) return;
  if (!confirm(`Delete ${shown.length} job${shown.length > 1 ? "s" : ""} and their fit reports? This cannot be undone.`)) return;
  let ok = 0;
  for (const j of shown) { if (await deleteJob(j.id)) ok++; }
  renderDashboard();
  showAlert("dash-alert", ok === shown.length ? "ok" : "warn", `Deleted ${ok} of ${shown.length}.`);
});

async function loadSessions() {
  sessionsCache = await jp.sessionsList();
  const el = document.getElementById("sess-list");
  if (!sessionsCache.length) { el.innerHTML = `<div class="card-sub">No sessions yet. Press Let's Start on Home and the run will appear here.</div>`; return; }
  const statusBadge = { running: "badge-blue", done: "badge-green", stopped: "badge-amber", failed: "badge-red" };
  el.innerHTML = sessionsCache.map((s) => {
    const scored = s.jobs.filter((j) => j.score != null);
    const avg = scored.length ? Math.round(scored.reduce((a, j) => a + j.score, 0) / scored.length) : 0;
    return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap">
        <div>
          <div class="card-title">${esc(fmtDate(s.startedAt))} · ${esc(s.titles || "(no titles)")}${s.locations ? ` in ${esc(s.locations)}` : ""}</div>
          <div class="card-sub">${s.jobs.length} job${s.jobs.length === 1 ? "" : "s"} · average ${avg}/100 · ${esc((s.sites || []).join(", "))}</div>
        </div>
        <span class="badge ${statusBadge[s.status] || "badge-blue"}">${esc(s.status)}</span>
      </div>
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
        <button class="btn btn-outline btn-sm" data-act="session-toggle" data-sid="${esc(s.id)}">Show jobs</button>
        <button class="btn btn-danger btn-sm" data-act="session-del" data-sid="${esc(s.id)}">Delete session &amp; its jobs</button>
        <button class="btn btn-outline btn-sm" data-act="session-clear" data-sid="${esc(s.id)}">Remove record only</button>
      </div>
      <div class="session-jobs" id="sj-${esc(s.id)}">
        ${s.jobs.map((j) => `
          <div class="job-row">
            <div class="job-row-info">
              <div class="job-row-title">${esc(j.title)}</div>
              <div class="job-row-sub">${esc(j.company)} · ${esc(j.site)}</div>
            </div>
            ${j.score != null ? `<span class="score ${scoreClass(j.score, j.verdict)}">${esc(j.score)}/100</span>` : ""}
            <div class="job-row-actions"><button class="btn btn-primary btn-sm" data-act="details" data-id="${esc(j.id)}">Details</button></div>
          </div>`).join("") || `<div class="card-sub">No jobs left in this session.</div>`}
      </div>
    </div>`;
  }).join("");
}

async function deleteSession(sid, withJobs) {
  const s = sessionsCache.find((x) => x.id === sid);
  if (!s) return;
  const msg = withJobs
    ? `Delete this session and its ${s.jobs.length} job${s.jobs.length === 1 ? "" : "s"} (including their fit reports)? This cannot be undone.`
    : "Remove this session record? The jobs stay in your Dashboard.";
  if (!confirm(msg)) return;
  if (withJobs) {
    let ok = 0;
    for (const j of s.jobs) if (await deleteJob(j.id)) ok++;
    if (ok < s.jobs.length) { showAlert("sess-alert", "warn", `Deleted ${ok} of ${s.jobs.length} jobs. The session was kept so you can retry.`); await loadSessions(); return; }
  }
  await jp.sessionsDelete(sid);
  showAlert("sess-alert", "ok", withJobs ? "Session and its jobs deleted." : "Session record removed.");
  await loadSessions();
}

// ── Gmail tracking ─────────────────────────────────────────────
document.addEventListener("change", async (e) => {
  if (e.target.id !== "detail-status") return;
  const id = e.target.dataset.id, status = e.target.value;
  const r = await jp.api({ path: `/api/jobs/${encodeURIComponent(id)}`, method: "PATCH", body: { status } });
  if (!r.ok) { alert(r.data?.error || "Could not change the status."); return; }
  const row = dashJobs.find((j) => j.id === id);
  if (row) row.status = status;
  renderDashboard();
});

async function markApplied(id, btn) {
  if (btn) btn.disabled = true;
  const r = await jp.api({ path: `/api/jobs/${encodeURIComponent(id)}`, method: "PATCH", body: { status: "applied" } });
  if (!r.ok) { if (btn) btn.disabled = false; alert(r.data?.error || "Could not update the status."); return; }
  const row = dashJobs.find((j) => j.id === id);
  if (row) row.status = "applied";
  renderDashboard();
}

async function gmailStatus() {
  const r = await jp.api({ path: "/api/auth/gmail/status", method: "GET" });
  return r.ok ? r.data : { connected: false, error: r.data?.error || "Could not reach JobPilot." };
}

async function loadGmail() {
  const s = await gmailStatus();
  const badge = document.getElementById("gmail-badge");
  badge.className = `badge ${s.connected ? "badge-green" : "badge-amber"}`;
  badge.textContent = s.connected ? `Connected${s.email ? ` · ${s.email}` : ""}` : s.error ? "Unavailable" : "Not connected";
  document.getElementById("btn-gmail-connect").style.display = s.connected ? "none" : "";
  document.getElementById("btn-gmail-disconnect").style.display = s.connected ? "" : "none";
  if (s.error) showAlert("gmail-alert", "error", s.error); else clearAlert("gmail-alert");
  return s;
}

let gmailPolling = false;
document.getElementById("btn-gmail-connect").addEventListener("click", async () => {
  if (gmailPolling) return;
  const r = await jp.api({ path: "/api/auth/gmail/start", method: "POST", body: {} });
  if (!r.ok || !r.data?.url) { showAlert("gmail-alert", "error", r.data?.error || "Could not start the Gmail connection."); return; }
  jp.openUrl(r.data.url);
  showAlert("gmail-alert", "info", "Finish signing in to Google in your browser. This page updates by itself when it is done.");
  gmailPolling = true;
  const t0 = Date.now();
  while (Date.now() - t0 < 3 * 60_000) {
    await new Promise((res) => setTimeout(res, 3000));
    const s = await gmailStatus();
    if (s.connected) { await loadGmail(); showAlert("gmail-alert", "ok", "Gmail connected."); gmailPolling = false; return; }
  }
  gmailPolling = false;
  showAlert("gmail-alert", "warn", "Did not see the connection finish. If you completed it, click the Gmail Tracking tab again.");
});

document.getElementById("btn-gmail-disconnect").addEventListener("click", async () => {
  if (!confirm("Disconnect Gmail? JobPilot will delete its access and stop tracking replies.")) return;
  const r = await jp.api({ path: "/api/auth/gmail/status", method: "DELETE" });
  if (!r.ok) { showAlert("gmail-alert", "error", r.data?.error || "Could not disconnect."); return; }
  await loadGmail();
  showAlert("gmail-alert", "ok", "Gmail disconnected.");
});

async function checkGmailForJob(id) {
  const out = document.getElementById("detail-gmail");
  out.innerHTML = `<div class="card-sub">Checking your inbox…</div>`;
  const s = await gmailStatus();
  if (!s.connected) {
    out.innerHTML = `<div class="alert alert-warn">Gmail is not connected yet.</div>
      <button class="btn btn-primary btn-sm" data-act="goto" data-page="gmail" style="margin-top:6px">Connect Gmail</button>`;
    return;
  }
  const r = await jp.api({ path: `/api/jobs/${encodeURIComponent(id)}/gmail`, method: "GET" });
  if (!r.ok) { out.innerHTML = `<div class="alert alert-error">${esc(r.data?.error || "Could not check Gmail.")}</div>`; return; }
  const emails = r.data.emails || [];
  // The server may have updated the status from what it found: show the current value.
  const jr = await jp.api({ path: `/api/jobs/${encodeURIComponent(id)}`, method: "GET" });
  if (jr.ok) {
    const sel = document.getElementById("detail-status");
    if (sel) sel.value = jr.data.job.status;
    const row = dashJobs.find((j) => j.id === id);
    if (row) { row.status = jr.data.job.status; renderDashboard(); }
  }
  out.innerHTML = emails.length ? emails.map((m) => `
    <div class="card" style="margin:0 0 8px">
      <div style="display:flex;justify-content:space-between;gap:8px">
        <div class="card-title" style="font-size:13px">${esc(m.subject || "(no subject)")}</div>
        ${m.detectedStatus ? `<span class="badge ${STATUS_BADGE[m.detectedStatus]}">${esc(m.detectedStatus)}</span>` : ""}
      </div>
      <div class="card-sub">${esc(m.from)} · ${esc(m.date)}</div>
      <div class="card-sub" style="margin-top:4px">${esc(m.snippet)}</div>
    </div>`).join("") + `<div class="card-sub">Statuses are guessed from keywords in the subject and preview, so check them. You can change the status above.</div>`
    : `<div class="card-sub">No emails found mentioning this company.</div>`;
}

document.getElementById("btn-gmail-sync").addEventListener("click", async () => {
  const btn = document.getElementById("btn-gmail-sync");
  const log = document.getElementById("gmail-sync-log");
  const s = await loadGmail();
  if (!s.connected) { log.textContent = "Connect Gmail first."; return; }
  const list = await jp.api({ path: "/api/jobs", method: "GET" });
  if (!list.ok) { log.textContent = list.data?.error || "Could not load your jobs."; return; }
  const targets = (list.data.jobs || []).filter((j) => ["saved", "applied", "interview"].includes(j.status)).slice(0, 40);
  if (!targets.length) { log.textContent = "No jobs to check."; return; }
  const before = new Map(targets.map((j) => [j.id, j.status]));
  btn.disabled = true;
  let done = 0, withMail = 0;
  for (const j of targets) {
    log.textContent = `Checking ${++done} of ${targets.length}…`;
    const r = await jp.api({ path: `/api/jobs/${encodeURIComponent(j.id)}/gmail`, method: "GET" });
    if (r.ok && (r.data.emails || []).length) withMail++;
    await new Promise((res) => setTimeout(res, 700));
  }
  const after = await jp.api({ path: "/api/jobs", method: "GET" });
  const changed = (after.ok ? after.data.jobs : []).filter((j) => before.has(j.id) && before.get(j.id) !== j.status);
  if (after.ok) dashJobs = after.data.jobs;
  log.innerHTML = `Checked ${targets.length} job${targets.length === 1 ? "" : "s"}; ${withMail} had related emails.<br>` +
    (changed.length ? changed.map((j) => `${esc(j.title)} (${esc(j.company)}): ${esc(before.get(j.id))} → <b>${esc(j.status)}</b>`).join("<br>")
                    : "No status changes.");
  btn.disabled = false;
});

// ── Profile ────────────────────────────────────────────────────
let profDraft = null;   // experience/education from the last parse; the form edits the rest

function fillProfileForm(p) {
  profDraft = p || null;
  const c = p?.contact || {}, links = c.links || [];
  const find = (re) => links.find((l) => re.test(l)) || "";
  const set = (id, v) => { document.getElementById(id).value = v || ""; };
  set("pf-name", p?.fullName); set("pf-headline", p?.headline);
  set("pf-email", c.email); set("pf-phone", c.phone); set("pf-location", c.location);
  set("pf-linkedin", find(/linkedin\.com/i)); set("pf-github", find(/github\.com/i));
  set("pf-website", links.find((l) => !/linkedin\.com|github\.com/i.test(l)) || "");
  set("pf-summary", p?.summary); set("pf-skills", (p?.skills || []).join(", "));
  const exp = (p?.experience || []).length, edu = (p?.education || []).length;
  document.getElementById("prof-preview").textContent = p ? `Also read from your CV: ${exp} job${exp === 1 ? "" : "s"}, ${edu} education entr${edu === 1 ? "y" : "ies"}.` : "";
}

function profileFromForm() {
  const v = (id) => document.getElementById(id).value.trim();
  return {
    fullName: v("pf-name"), headline: v("pf-headline"), summary: v("pf-summary"),
    contact: { email: v("pf-email"), phone: v("pf-phone"), location: v("pf-location"), links: [v("pf-linkedin"), v("pf-github"), v("pf-website")].filter(Boolean) },
    experience: profDraft?.experience || [], education: profDraft?.education || [],
    skills: v("pf-skills").split(",").map((s) => s.trim()).filter(Boolean),
  };
}

async function loadProfile() {
  const st = document.getElementById("prof-status");
  const r = await jp.api({ path: "/api/profile", method: "GET" });
  if (!r.ok) { st.textContent = r.data?.error || "Connect to JobPilot in Settings first."; return; }
  const p = r.data.profile;
  if (!p) { st.textContent = "No profile saved yet."; fillProfileForm(null); return; }
  st.textContent = "Profile saved. You can re-paste an updated CV and save again.";
  document.getElementById("prof-cv").value = p.rawCv || "";
  fillProfileForm(p.structured);
}

document.getElementById("btn-save-profile").addEventListener("click", async () => {
  const btn = document.getElementById("btn-save-profile");
  const cv = document.getElementById("prof-cv").value.trim();
  if (cv.length < 50) { showAlert("prof-alert", "error", "Paste your full CV first (at least a few lines)."); return; }
  btn.disabled = true;
  showAlert("prof-alert", "info", "Reading your CV with your AI key… this can take a minute.");
  try {
    const parsed = await jp.api({ path: "/api/profile/parse", method: "POST", body: { cv }, ai: true });
    if (!parsed.ok) { showAlert("prof-alert", "error", parsed.data?.error || "Could not read the CV."); return; }
    fillProfileForm(parsed.data.structured);
    showAlert("prof-alert", "ok", "Form filled from your CV. Check it below, then press Save profile.");
  } finally {
    btn.disabled = false;
  }
});

document.getElementById("btn-save-details").addEventListener("click", async () => {
  const cv = document.getElementById("prof-cv").value.trim();
  const structured = profileFromForm();
  if (!structured.fullName) { showAlert("prof-save-alert", "error", "Full name is required."); return; }
  const btn = document.getElementById("btn-save-details");
  btn.disabled = true;
  try {
    const saved = await jp.api({ path: "/api/profile", method: "PUT", body: { rawCv: cv, structured } });
    if (!saved.ok) { showAlert("prof-save-alert", "error", saved.data?.error || "Could not save the profile."); return; }
    showAlert("prof-save-alert", "ok", "Profile saved. Now use Let's Start on Home.");
    document.getElementById("prof-status").textContent = "Profile saved. Paste a new CV any time to refresh it.";
  } finally {
    btn.disabled = false;
  }
});

function showAlert(id, type, msg) {
  const el = document.getElementById(id);
  if (!el) return;
  const cls = { ok:"alert-ok", warn:"alert-warn", error:"alert-error", info:"alert-info" }[type] || "alert-info";
  el.innerHTML = `<div class="alert ${cls}">${esc(msg)}</div>`;
}

function clearAlert(id) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = "";
}
