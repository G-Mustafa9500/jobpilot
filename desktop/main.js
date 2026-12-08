const { app, BrowserWindow, ipcMain, shell, session } = require("electron");
const path = require("path");
const Store = require("electron-store");

const store = new Store();

let mainWin = null;
let scraperWin = null; // hidden window for job site browsing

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

  scraperWin.on("closed", () => { scraperWin = null; });
  return scraperWin;
}

// ── IPC handlers ─────────────────────────────────────────────

// Settings
ipcMain.handle("settings:get", () => store.store);
ipcMain.handle("settings:set", (_, data) => {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;

  // Explicit allowlist — only known keys with their expected types are written.
  // jpPassword is stored as plaintext (electron-store limitation; keytar is deferred to Wave 4).
  const STRING_KEYS = ["jpUrl", "jpEmail", "jpPassword", "aiProvider", "aiKey", "aiModel", "firstName", "lastName", "phone"];

  for (const key of STRING_KEYS) {
    if (key in data) {
      const val = data[key];
      if (typeof val !== "string") return false;
      store.set(key, val);
    }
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
  const urls = {
    linkedin: "https://www.linkedin.com/login",
    indeed:   "https://secure.indeed.com/account/login",
  };
  const target = urls[site];
  if (!target) return { error: "Unknown site." };

  const win = ensureScraperWindow(true);
  win.loadURL(target);
  win.setTitle(`JobPilot — Log in to ${site}`);
  return { ok: true };
});

// Search LinkedIn jobs
ipcMain.handle("scraper:search", async (_, { site, query, location, remote }) => {
  try {
    const win = ensureScraperWindow(false);
    const url = buildSearchUrl(site, query, location, remote);
    await loadUrl(win, url);
    await wait(2500); // let page render

    const jobs = await win.webContents.executeJavaScript(
      getExtractScript(site)
    );
    return { jobs };
  } catch (err) {
    return { error: err.message };
  }
});

// Fetch full job description from a job URL
ipcMain.handle("scraper:fetch-job", async (_, { url }) => {
  try {
    const win = ensureScraperWindow(false);
    await loadUrl(win, url);
    await wait(2000);

    const data = await win.webContents.executeJavaScript(`
      (function() {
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
          "[class*=description],[class*=jobDescription],[id*=jobDescription],article,main"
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
    return `https://www.indeed.com/jobs?q=${q}&l=${l}${remote ? "&remotejob=032b3046-06a3-4876-8dfd-474eb5e7ed11" : ""}`;
  }
  return `https://remotive.com/remote-jobs?search=${q}`;
}

function getExtractScript(site) {
  if (site === "linkedin") {
    return `
      (function() {
        const cards = Array.from(document.querySelectorAll(".job-card-container, .jobs-search-results__list-item"));
        return cards.slice(0, 25).map(card => ({
          title: card.querySelector(".job-card-list__title, .base-search-card__title")?.innerText?.trim() || "",
          company: card.querySelector(".job-card-container__company-name, .base-search-card__subtitle")?.innerText?.trim() || "",
          location: card.querySelector(".job-card-container__metadata-item, .job-search-card__location")?.innerText?.trim() || "",
          url: card.querySelector("a[href*='/jobs/view/']")?.href || "",
        })).filter(j => j.title && j.url);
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
          url: "https://www.indeed.com" + (card.querySelector("a[data-jk]")?.getAttribute("href") || ""),
        })).filter(j => j.title);
      })()
    `;
  }
  return "[]";
}

function loadUrl(win, url) {
  return new Promise((resolve, reject) => {
    win.webContents.once("did-finish-load", resolve);
    win.webContents.once("did-fail-load", (_, code, desc) => reject(new Error(desc)));
    win.loadURL(url);
  });
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ── App lifecycle ─────────────────────────────────────────────
app.whenReady().then(createMainWindow);
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createMainWindow(); });
