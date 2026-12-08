/* global jp */
"use strict";

// ── State ──────────────────────────────────────────────────────
let settings = {};
let rules = {};
let searchResults = [];
let jpToken = null; // JobPilot session cookie from login

// ── Init ───────────────────────────────────────────────────────
(async function init() {
  settings = await jp.getSettings();
  rules = settings.rules || {};
  loadSettingsForm();
  loadRulesForm();
  updateConnectionBadge();
  if (settings.jpUrl && settings.jpEmail && settings.jpPassword) {
    await jpLogin(); // auto-connect on start
  }
})();

// ── Page / Tab navigation ──────────────────────────────────────
document.querySelectorAll(".nav-item[data-page]").forEach((el) => {
  el.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
    document.querySelectorAll(".page").forEach((p) => p.classList.remove("active"));
    el.classList.add("active");
    document.getElementById(`page-${el.dataset.page}`).classList.add("active");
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

// ── Search ─────────────────────────────────────────────────────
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

  // Switch to results tab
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
        <button class="btn btn-outline btn-sm" onclick="openJob(${i})">View</button>
        <button class="btn btn-primary btn-sm" onclick="analyzeJob(${i})" ${!jpToken ? "disabled title='Connect to JobPilot first (Settings)'" : ""}>
          Analyze fit
        </button>
      </div>
    </div>
  `).join("");
}

function setSearchBusy(busy) {
  document.getElementById("btn-search").disabled = busy;
  document.getElementById("search-spinner").style.display = busy ? "inline-block" : "none";
}

// ── Open job in browser ────────────────────────────────────────
window.openJob = (i) => {
  const job = searchResults[i];
  if (job?.url) jp.openUrl(job.url);
};

// ── Analyze job → send to JobPilot web app ─────────────────────
window.analyzeJob = async (i) => {
  const job = searchResults[i];
  if (!job) return;

  const btn = document.querySelectorAll('.job-row-actions .btn-primary')[i];
  if (btn) { btn.disabled = true; btn.textContent = "Fetching…"; }

  // 1. Fetch full description from job URL via scraper window
  let description = "";
  let title = job.title;
  let company = job.company;

  if (job.url) {
    const fetched = await jp.fetchJob(job.url);
    if (fetched.job) {
      description = fetched.job.description || "";
      if (fetched.job.title) title = fetched.job.title;
      if (fetched.job.company) company = fetched.job.company;
    }
  }

  if (!description) {
    if (btn) { btn.disabled = false; btn.textContent = "Analyze fit"; }
    showAlert("search-alert", "warn", `Could not fetch job description for "${job.title}". The site may require login.`);
    return;
  }

  // 2. Send to JobPilot API
  const jpUrl = (settings.jpUrl || "").replace(/\/$/, "");
  if (!jpUrl || !jpToken) {
    showAlert("search-alert", "warn", "Connect to JobPilot first in Settings.");
    if (btn) { btn.disabled = false; btn.textContent = "Analyze fit"; }
    return;
  }

  if (btn) btn.textContent = "Analyzing…";

  try {
    const r = await fetch(`${jpUrl}/api/jobs/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Cookie": `jp_session=${jpToken}`,
        ...(settings.aiProvider ? {
          "x-ai-provider": settings.aiProvider,
          "x-ai-key": settings.aiKey,
          "x-ai-model": settings.aiModel,
        } : {}),
      },
      body: JSON.stringify({ title, company, url: job.url, description }),
    });

    const data = await r.json();
    if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);

    // Open result in browser
    jp.openUrl(`${jpUrl}/jobs/${data.id}`);

    // Auto-apply check
    await maybeAutoApply(job, data.id, { title, company, description });

  } catch (err) {
    showAlert("search-alert", "error", `Analyze failed: ${err.message}`);
  }

  if (btn) { btn.disabled = false; btn.textContent = "Analyze fit"; }
};

// ── Auto-apply logic ───────────────────────────────────────────
async function maybeAutoApply(job, jobId, { title, company }) {
  if (!rules.mode || rules.mode === "off") return;

  const jpUrl = (settings.jpUrl || "").replace(/\/$/, "");

  // Fetch score from API
  const r = await fetch(`${jpUrl}/api/jobs/${jobId}`, {
    headers: { "Cookie": `jp_session=${jpToken}` },
  });
  if (!r.ok) return;
  const { job: saved } = await r.json();
  const score = saved?.fit?.score ?? 0;

  const minScore = parseInt(rules.score || "70", 10);
  if (score < minScore) return; // below threshold

  // Check exclusion list
  const excluded = (rules.exclude || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (excluded.some((e) => company.toLowerCase().includes(e))) return;

  // Fetch tailored documents
  const tailorRes = await fetch(`${jpUrl}/api/jobs/${jobId}/tailor`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Cookie": `jp_session=${jpToken}`,
      ...(settings.aiProvider ? {
        "x-ai-provider": settings.aiProvider,
        "x-ai-key": settings.aiKey,
        "x-ai-model": settings.aiModel,
      } : {}),
    },
  });
  if (!tailorRes.ok) return;
  const { tailor } = await tailorRes.json();

  // Fill application form fields
  const fields = {
    "first name": settings.firstName || "",
    "last name":  settings.lastName  || "",
    "email":      settings.jpEmail   || "",
    "cover letter": tailor?.coverLetter?.body || "",
    "phone":      settings.phone     || "",
  };

  const result = await jp.autoApply(job.url, fields);

  if (result.ok && rules.mode === "fill") {
    showAlert("search-alert", "info", `✦ Auto-fill done for "${title}". Review the form and click Submit.`);
  }
}

// ── Login buttons ──────────────────────────────────────────────
document.getElementById("btn-li-login").addEventListener("click", async () => {
  const r = await jp.openLogin("linkedin");
  if (r.ok) document.getElementById("li-status").textContent = "Session: browser opened — log in then close the window";
});

document.getElementById("btn-in-login").addEventListener("click", async () => {
  const r = await jp.openLogin("indeed");
  if (r.ok) document.getElementById("in-status").textContent = "Session: browser opened — log in then close the window";
});

// ── Settings ───────────────────────────────────────────────────
function loadSettingsForm() {
  document.getElementById("set-url").value      = settings.jpUrl      || "";
  document.getElementById("set-email").value    = settings.jpEmail    || "";
  document.getElementById("set-password").value = settings.jpPassword || "";
}

document.getElementById("btn-save-settings").addEventListener("click", async () => {
  settings.jpUrl      = document.getElementById("set-url").value.trim().replace(/\/$/, "");
  settings.jpEmail    = document.getElementById("set-email").value.trim();
  settings.jpPassword = document.getElementById("set-password").value;

  await jp.saveSettings(settings);
  const ok = await jpLogin();
  if (ok) showAlert("settings-alert", "ok", "Connected to JobPilot.");
  else    showAlert("settings-alert", "error", "Could not connect. Check URL and credentials.");
});

async function jpLogin() {
  if (!settings.jpUrl || !settings.jpEmail || !settings.jpPassword) return false;
  try {
    const r = await fetch(`${settings.jpUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: settings.jpEmail, password: settings.jpPassword }),
    });
    if (!r.ok) { updateConnectionBadge(false); return false; }
    // Extract session cookie value from Set-Cookie header
    const cookie = r.headers.get("set-cookie") || "";
    const match = cookie.match(/jp_session=([^;]+)/);
    jpToken = match ? match[1] : null;
    updateConnectionBadge(true);
    return true;
  } catch { updateConnectionBadge(false); return false; }
}

function updateConnectionBadge(connected) {
  const badge = document.getElementById("jp-url-badge");
  if (connected === true)  { badge.className = "badge badge-green"; badge.textContent = "Connected"; }
  else if (connected === false) { badge.className = "badge badge-red"; badge.textContent = "Not connected"; }
  else { badge.className = "badge badge-amber"; badge.textContent = "Not connected"; }
}

// ── Rules ──────────────────────────────────────────────────────
function loadRulesForm() {
  document.getElementById("rule-score").value     = rules.score    || "70";
  document.getElementById("rule-titles").value    = rules.titles   || "";
  document.getElementById("rule-locations").value = rules.locations|| "";
  document.getElementById("rule-exclude").value   = rules.exclude  || "";
  document.getElementById("rule-maxday").value    = rules.maxday   || "10";
  document.getElementById("rule-mode").value      = rules.mode     || "off";
}

document.getElementById("btn-save-rules").addEventListener("click", async () => {
  rules = {
    score:     document.getElementById("rule-score").value.trim(),
    titles:    document.getElementById("rule-titles").value.trim(),
    locations: document.getElementById("rule-locations").value.trim(),
    exclude:   document.getElementById("rule-exclude").value.trim(),
    maxday:    document.getElementById("rule-maxday").value.trim(),
    mode:      document.getElementById("rule-mode").value,
  };
  settings.rules = rules;
  await jp.saveSettings(settings);
  showAlert("rules-alert", "ok", "Rules saved.");
});

// ── Helpers ────────────────────────────────────────────────────
function esc(str) {
  return String(str || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
}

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
