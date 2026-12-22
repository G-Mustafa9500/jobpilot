"use strict";
// Leads = people who publicly said they need a developer, a website or an app.
// Pure text work (no browser), so it can be tested alone. Nothing here contacts anyone.
const social = require("./social");

// "need / looking for / want ... developer / website / app ..." within one sentence.
const WANT = "(need|needs|needed|looking for|looking to hire|want to hire|wanting|want|seeking|searching for|require|requires|required|hiring|can anyone|anyone know|who can|recommend)";
const THING = "(developer|developers|dev|programmer|engineer|freelancer|web ?developer|web ?designer|web ?site|web ?app|website|app|landing page|shopify|wordpress|woocommerce|e-?commerce|online store|webshop|front-?end|back-?end|full[- ]?stack|mvp|saas|software|portal|dashboard|chatbot|automation|plugin|api)";
const NEED_RE = new RegExp(`\\b${WANT}\\b[^.\\n]{0,70}\\b${THING}\\b`, "i");
const BUILD_RE = /\b(build|make|create|develop|design|fix)\b[^.\n]{0,25}\b(me|us|my|our)\b[^.\n]{0,30}\b(website|web ?site|app|store|shop|landing page|platform)\b/i;

// People selling their own work are competition, not leads.
const OFFER_RE = /(\[for hire\]|\bfor hire\b|hire me\b|\bmy services\b|\bi (will|can|do)\b[^.\n]{0,25}\b(build|develop|design|create|make|code)\b|\bwe (offer|provide|build|specialize)\b|available for (hire|work|freelance|projects)|\bmy portfolio\b|\bi offer\b|(^|\n)\s*i['’]?m an? [^.\n]{0,40}(developer|designer|engineer|freelancer))/i;

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BAD_EMAIL = /^(noreply|no-reply|donotreply|example|test)@|@(example|test)\./i;
const BUDGET_RE = /(\$\s?\d[\d,.]*\s?(k|usd)?|\d[\d,.]*\s?(usd|dollars|eur|gbp|pkr|aed)\b|budget[^.\n]{0,30}\d[\d,.]*)/i;

const isNeed = (t) => NEED_RE.test(t) || BUILD_RE.test(t);
const isOffer = (t) => OFFER_RE.test(t);

function emailsIn(text) {
  return [...new Set((String(text || "").match(EMAIL_RE) || []).filter((e) => !BAD_EMAIL.test(e)))].slice(0, 3);
}

// One raw post -> a lead, or null when it is not a usable request for help.
//   trustNeed: the source already guarantees the person is asking for help.
function leadFromPost({ source, text, author, permalink, links, trustNeed, keyword }) {
  const clean = String(text || "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (clean.length < 40 || clean.length > 8000) return null;
  if (isOffer(clean)) return null;
  // A real client post explains the job; a one-line question is usually someone learning.
  if (!trustNeed && (clean.length < 80 || !isNeed(clean))) return null;
  if (keyword && !social.matchesQuery(clean, keyword)) return null;
  const url = String(permalink || "").slice(0, 500);
  if (!/^https?:\/\//i.test(url)) return null;
  const first = clean.split("\n").map((s) => s.trim()).find((s) => s.length >= 8) || "";
  const title = first.replace(/https?:\/\/\S+/gi, "").replace(/\s+/g, " ").trim().slice(0, 120) || "Needs help";
  const budget = (clean.match(BUDGET_RE) || [""])[0].trim().slice(0, 40);
  const apply = social.firstExternalLink(links, clean);
  return {
    source,
    title,
    author: String(author || "").replace(/\s+/g, " ").trim().slice(0, 80),
    url,
    text: clean,
    emails: emailsIn(clean),
    link: apply && !social.isPostUrl(apply) ? apply.slice(0, 500) : "",
    budget,
  };
}

module.exports = { NEED_RE, isNeed, isOffer, emailsIn, leadFromPost };
