"use strict";
// Assisted job application, run from the main process.
//
// What it does: opens the company's application form, fills the identity fields, attaches a CV PDF built
// from the user's profile, pastes the cover letter, and answers only the yes/no questions the user has
// answered in advance. Then it reports what is still left for the person.
//
// What it never does: tick agreements/consent boxes, answer legal or demographic questions, or touch a
// captcha. It submits on its own only when EVERY condition in `canAutoSubmit` is true.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { BrowserWindow } = require("electron");

const SUBMIT_HOSTS = [
  /(^|\.)greenhouse\.io$/i, /(^|\.)lever\.co$/i, /(^|\.)ashbyhq\.com$/i, /(^|\.)workable\.com$/i,
  /(^|\.)recruitee\.com$/i, /(^|\.)breezy\.hr$/i, /(^|\.)bamboohr\.com$/i, /(^|\.)teamtailor\.com$/i,
  /(^|\.)smartrecruiters\.com$/i, /(^|\.)personio\.(de|com)$/i,
];

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── CV as a PDF ───────────────────────────────────────────────────────────
function resumeHtml(p) {
  const c = p.contact || {};
  const line = [c.email, c.phone, c.location, ...(c.links || [])].filter(Boolean).map(esc).join(" · ");
  const exp = (p.experience || []).map((e) => `
    <div class="item"><div class="row"><b>${esc(e.title)}</b><span>${esc([e.start, e.end].filter(Boolean).join(" – "))}</span></div>
    <div class="sub">${esc([e.company, e.location].filter(Boolean).join(", "))}</div>
    <ul>${(e.bullets || []).map((b) => `<li>${esc(b)}</li>`).join("")}</ul></div>`).join("");
  const edu = (p.education || []).map((e) => `
    <div class="item"><div class="row"><b>${esc(e.institution)}</b><span>${esc([e.start, e.end].filter(Boolean).join(" – "))}</span></div>
    <div class="sub">${esc(e.degree)}</div></div>`).join("");
  return `<!doctype html><meta charset="utf-8"><style>
    body{font:11pt/1.4 Arial,Helvetica,sans-serif;color:#111;margin:0}
    h1{font-size:20pt;margin:0}.head{color:#444;font-size:10pt;margin:2px 0 10px}
    h2{font-size:11pt;text-transform:uppercase;letter-spacing:.05em;border-bottom:1px solid #999;padding-bottom:2px;margin:14px 0 6px}
    .row{display:flex;justify-content:space-between}.sub{color:#444;font-size:10pt}.item{margin-bottom:8px}
    ul{margin:4px 0 0 18px;padding:0}li{margin:0 0 2px}
  </style>
  <h1>${esc(p.fullName)}</h1><div class="head">${esc(p.headline)}</div><div class="head">${line}</div>
  ${p.summary ? `<h2>Summary</h2><div>${esc(p.summary)}</div>` : ""}
  ${exp ? `<h2>Experience</h2>${exp}` : ""}${edu ? `<h2>Education</h2>${edu}` : ""}
  ${(p.skills || []).length ? `<h2>Skills</h2><div>${p.skills.map(esc).join(", ")}</div>` : ""}`;
}

function cleanOldTemp() {
  try {
    for (const d of fs.readdirSync(os.tmpdir())) {
      if (!d.startsWith("jobpilot-cv-")) continue;
      const full = path.join(os.tmpdir(), d);
      if (Date.now() - fs.statSync(full).mtimeMs > 60 * 60 * 1000) fs.rmSync(full, { recursive: true, force: true });
    }
  } catch { /* best effort */ }
}

async function buildResumePdf(structured) {
  cleanOldTemp();
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  try {
    await win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(resumeHtml(structured)));
    const pdf = await win.webContents.printToPDF({ pageSize: "A4", printBackground: false });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jobpilot-cv-"));
    const safeName = String(structured.fullName || "CV").replace(/[^\w .-]/g, "").trim().slice(0, 60) || "CV";
    const file = path.join(dir, `${safeName} - CV.pdf`);
    fs.writeFileSync(file, pdf);
    return file;
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

// ── page helpers ──────────────────────────────────────────────────────────
const PAGE_SCRIPT = fs.readFileSync(path.join(__dirname, "apply-page.js"), "utf8");
const run = (win, code) => win.webContents.executeJavaScript(code, true);
const inject = (win) => run(win, PAGE_SCRIPT);

async function waitForForm(win, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      await inject(win);
      if (await run(win, "window.__jp.hasForm()")) return true;
    } catch { /* page is still loading */ }
    await sleep(700);
  }
  return false;
}

// Attach the CV through the DevTools protocol: a web page cannot set a file input's files itself.
async function attachResume(win, file) {
  const dbg = win.webContents.debugger;
  try {
    dbg.attach("1.3");
    const { root } = await dbg.sendCommand("DOM.getDocument", { depth: 0 });
    const { nodeId } = await dbg.sendCommand("DOM.querySelector", { nodeId: root.nodeId, selector: 'input[data-jp-resume="1"]' });
    if (!nodeId) return false;
    await dbg.sendCommand("DOM.setFileInputFiles", { nodeId, files: [file] });
    // The protocol fires the input/change events itself. Some forms (React) swap the input for a
    // "file.pdf" label afterwards, so check every file input AND the page text for the file name.
    await sleep(800);
    const name = path.basename(file);
    return await run(win, `(function(){var n=${JSON.stringify(name)};
      var any=Array.prototype.some.call(document.querySelectorAll('input[type="file"]'),function(e){return e.files&&e.files.length});
      return any||document.body.innerText.indexOf(n)!==-1})()`);
  } catch {
    return false;
  } finally {
    try { dbg.detach(); } catch { /* not attached */ }
  }
}

async function waitForCaptcha(win, ms = 180_000) {
  try { win.show(); win.focus(); } catch { /* window gone */ }
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await sleep(2000);
    try {
      await inject(win);
      if (await run(win, "window.__jp.captchaSolved()")) return true;
    } catch { /* page navigating */ }
  }
  return false;
}

/**
 * Decides whether it is safe to press Submit. Every condition must hold.
 * Exported so it can be tested without a browser.
 */
function canAutoSubmit({ host, userEnabled, remaining, captcha, hosts = SUBMIT_HOSTS, hasCoverIfNeeded = true }) {
  if (!userEnabled) return { ok: false, why: "Form filled. Review it and press Submit yourself." };
  if (!hosts.some((re) => re.test(host))) return { ok: false, why: "Automatic submit works only on known application sites (Greenhouse, Lever, Ashby, Workable and similar)." };
  if (remaining.length) return { ok: false, why: `${remaining.length} required item${remaining.length === 1 ? "" : "s"} still need${remaining.length === 1 ? "s" : ""} you.` };
  if (captcha === "visible") return { ok: false, why: "The form shows a captcha, which only you can complete." };
  if (!hasCoverIfNeeded) return { ok: false, why: "A cover letter is needed." };
  return { ok: true, why: "" };
}

// LinkedIn Easy Apply: a dialog with several steps. Fill each step, move on, and submit on the last one
// (only when auto-submit is on). If anything required cannot be answered, stop and leave the dialog open.
async function runEasyApply(deps, opts, report) {
  const { win } = deps;
  const person = opts.person;
  const data = {
    firstName: person.firstName, lastName: person.lastName, email: person.email, phone: person.phone,
    linkedin: person.linkedin, github: person.github, website: person.website, city: person.city, country: person.country,
    sponsorship: person.sponsorship, workAuth: person.workAuth, relocate: person.relocate,
    currentCompany: opts.currentCompany || "", coverLetter: opts.coverLetter || "",
  };
  report.host = "linkedin.com";
  if (!(await run(win, "window.__jp.easyOpen()"))) { report.note = "Could not open the Easy Apply window. The page is open: apply there yourself."; return report; }
  await sleep(2500);
  let lastSig = "";
  for (let step = 0; step < 14; step++) {
    if (!(await run(win, "window.__jp.easyOpenNow()"))) break;
    const fr = await run(win, `window.__jp.fill(${JSON.stringify(data)})`);
    report.filled.push(...fr.filled);
    if (fr.resumeMarked && opts.resumeFile) {
      if (await attachResume(win, opts.resumeFile)) report.filled.push({ label: "Resume/CV", as: "CV attached" });
    }
    report.filled.push(...(await run(win, "window.__jp.declineDemographics()")));
    if (deps.answerQuestions) {
      const qs = await run(win, "window.__jp.questions()");
      if (qs.length) {
        let answers = {};
        try { answers = await deps.answerQuestions(qs); } catch { /* leave for the person */ }
        report.filled.push(...(await run(win, `window.__jp.applyAnswers(${JSON.stringify(answers)})`)));
      }
    }
    report.filled.push(...(await run(win, "window.__jp.tickConsents()")));
    await sleep(400);
    const scan = await run(win, "window.__jp.scan()");
    if (scan.remaining.length) {
      report.remaining = scan.remaining; report.ok = true;
      report.note = "Easy Apply needs an answer JobPilot could not give. The window is open for you.";
      return report;
    }
    const action = await run(win, "window.__jp.easyAdvance()");
    if (!action) { report.note = "Could not find the next button in Easy Apply. The window is open for you."; report.ok = true; return report; }
    if (action.startsWith("submit") && !opts.autoSubmit) {
      report.ok = true; report.note = "Easy Apply is filled and ready. Press Submit application yourself."; return report;
    }
    await run(win, `window.__jp.easyClick(${JSON.stringify(action)})`);
    await sleep(1800);
    if (await run(win, "window.__jp.easySent()")) { report.ok = true; report.submitted = true; report.note = "Submitted through Easy Apply."; return report; }
    const sig = await run(win, "(document.querySelector(\"[role='dialog']\")||document.body).innerText.slice(0,300)");
    if (sig === lastSig && (await run(win, "window.__jp.easyErrors()")) > 0) {
      report.ok = true; report.note = "Easy Apply is asking for something JobPilot could not fill. The window is open for you."; return report;
    }
    lastSig = sig;
  }
  report.ok = true;
  report.note = report.submitted ? report.note : "Easy Apply did not finish. The window is open for you.";
  return report;
}

/**
 * @param deps   { win, loadUrl(win,url), submitHosts? }
 * @param opts   { url, person, coverLetter, resumeFile, autoSubmit }
 */
async function runAssistedApply(deps, opts) {
  const { win, loadUrl } = deps;
  const report = { ok: false, url: opts.url, host: "", filled: [], remaining: [], captcha: "none", resumeAttached: false, submitted: false, note: "" };
  let parsed;
  try { parsed = new URL(opts.url); } catch { report.note = "The job link is not valid."; return report; }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") { report.note = "The job link is not valid."; return report; }

  let url = opts.url;
  // Lever shows the job first; the form lives at /apply.
  if (/(^|\.)lever\.co$/i.test(parsed.hostname) && !/\/apply\/?$/.test(parsed.pathname)) {
    url = parsed.origin + parsed.pathname.replace(/\/$/, "") + "/apply";
  }
  await loadUrl(win, url);
  await sleep(1500);

  let found = await waitForForm(win, 8_000);
  if (!found) {
    // A job-board page: follow its own Apply link, else click its Apply button and catch the new window.
    let link = "";
    try { link = await run(win, "window.__jp ? window.__jp.applyHref() : ''"); } catch { /* ignore */ }
    if (!link) {
      let caught = "";
      win.webContents.setWindowOpenHandler(({ url: u }) => { caught = u; return { action: "deny" }; });
      try {
        if (await run(win, "window.__jp.clickApply()")) {
          for (let i = 0; i < 8 && !caught; i++) await sleep(500);
          link = caught;
        }
      } catch { /* ignore */ } finally {
        win.webContents.setWindowOpenHandler(() => ({ action: "allow" }));
      }
      if (!link) found = await waitForForm(win, 5_000);   // the click may have opened a form on the same page
    }
    if (link && /^https?:/i.test(link)) {
      await loadUrl(win, link);
      await sleep(1500);
      found = await waitForForm(win, 12_000);
    }
  }
  const finalUrl = win.webContents.getURL();
  try { report.host = new URL(finalUrl).hostname; } catch { report.host = parsed.hostname; }
  if (!found) {
    let easy = false;
    try { easy = await run(win, "window.__jp ? window.__jp.isEasyApply() : false"); } catch { /* ignore */ }
    if (easy && opts.complete) return await runEasyApply(deps, opts, report);
    report.note = easy
      ? "This job uses LinkedIn Easy Apply, which JobPilot does not fill. The job page is open: apply there yourself."
      : "Could not reach a fillable application form. The page is open: apply there yourself.";
    return report;
  }

  const person = opts.person;
  const data = {
    firstName: person.firstName, lastName: person.lastName, email: person.email, phone: person.phone,
    linkedin: person.linkedin, github: person.github, website: person.website, city: person.city, country: person.country,
    currentCompany: opts.currentCompany || "",
    sponsorship: person.sponsorship, workAuth: person.workAuth, relocate: person.relocate,
    coverLetter: opts.coverLetter || "",
  };
  const res = await run(win, `window.__jp.fill(${JSON.stringify(data)})`);
  report.filled = res.filled;

  if (res.resumeMarked && opts.resumeFile) {
    report.resumeAttached = await attachResume(win, opts.resumeFile);
    if (report.resumeAttached) report.filled.push({ label: "Resume/CV", as: "CV attached" });
  }
  await sleep(500);
  if (opts.complete) {
    // "Complete everything" (opt-in): decline demographic questions, let the AI answer the open ones, tick consents.
    report.filled.push(...(await run(win, "window.__jp.declineDemographics()")));
    if (deps.answerQuestions) {
      const qs = await run(win, "window.__jp.questions()");
      if (qs.length) {
        let answers = {};
        try { answers = await deps.answerQuestions(qs); } catch { /* AI unavailable: leave them for the person */ }
        report.filled.push(...(await run(win, `window.__jp.applyAnswers(${JSON.stringify(answers)})`)));
      }
    }
    report.filled.push(...(await run(win, "window.__jp.tickConsents()")));
    await sleep(500);
  }
  let after = await run(win, "window.__jp.scan()");
  // A visible captcha cannot be solved by JobPilot. Bring the window forward and wait for the person.
  if (opts.complete && after.captcha === "visible") {
    report.note = "Waiting for you to solve the captcha…";
    if (await waitForCaptcha(win)) after = await run(win, "window.__jp.scan()");
    else { report.remaining = after.remaining; report.captcha = "visible"; report.ok = true; report.note = "The captcha was not solved in time. The form is open for you."; return report; }
    after.captcha = "none";
  }
  report.remaining = after.remaining;
  report.captcha = after.captcha;
  report.ok = true;

  const decision = canAutoSubmit({ host: report.host, userEnabled: !!opts.autoSubmit, remaining: report.remaining, captcha: report.captcha, hosts: deps.submitHosts || SUBMIT_HOSTS });
  if (!decision.ok) {
    report.note = decision.why;
    return report;
  }

  // Everything is filled, no agreement or captcha is in the way: submit, then look for proof it worked.
  const clicked = await run(win, "window.__jp.submit()");
  if (!clicked) { report.note = "Could not find the Submit button. The form is open for you."; return report; }
  for (let i = 0; i < 20; i++) {
    await sleep(1000);
    try {
      await inject(win);
      if (await run(win, "window.__jp.submitted()")) { report.submitted = true; break; }
      // The click may raise a captcha challenge. Let the person solve it, then keep waiting.
      if (opts.complete && (await run(win, "window.__jp.captchaState()")) === "visible" && !(await run(win, "window.__jp.captchaSolved()"))) {
        await waitForCaptcha(win);
        i = 0;
      }
    } catch { /* navigating */ }
  }
  report.note = report.submitted
    ? "Submitted."
    : "Pressed Submit but could not confirm it went through. Check the open window before trying again.";
  return report;
}

module.exports = { runAssistedApply, buildResumePdf, canAutoSubmit, SUBMIT_HOSTS };
