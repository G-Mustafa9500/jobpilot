import * as cheerio from "cheerio";

// SSRF guard — block private/localhost/link-local IPs
const BLOCKED = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.0\.0\.0|::1|fc00:|fd)/i;

export async function fetchJobPage(url: string): Promise<string> {
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new Error("Invalid URL."); }
  if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Only http/https URLs are supported.");
  if (BLOCKED.test(parsed.hostname)) throw new Error("URL not allowed.");

  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; JobPilot/1.0; +https://jobpilot.app)",
      "Accept": "text/html,application/xhtml+xml",
      "Accept-Language": "en-US,en;q=0.9",
    },
    signal: AbortSignal.timeout(15_000),
    redirect: "follow",
  });

  if (!res.ok) throw new Error(`Could not fetch page (HTTP ${res.status}).`);
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("html")) throw new Error("URL does not point to an HTML page.");
  return res.text();
}

export type ExtractedJob = {
  title: string;
  company: string;
  description: string;
  source: "structured" | "heuristic";
};

export function extractJobFromHtml(html: string): ExtractedJob {
  const $ = cheerio.load(html);

  // 1. Try JSON-LD JobPosting schema (most reliable)
  const jsonLdBlocks = $('script[type="application/ld+json"]').toArray();
  for (const el of jsonLdBlocks) {
    try {
      const data = JSON.parse($(el).html() ?? "{}");
      const job = Array.isArray(data) ? data.find((d) => d["@type"] === "JobPosting") : data["@type"] === "JobPosting" ? data : null;
      if (job) {
        const descHtml = job.description ?? "";
        const descText = cheerio.load(descHtml).text().trim();
        return {
          title: job.title ?? "",
          company: job.hiringOrganization?.name ?? "",
          description: descText.slice(0, 20_000),
          source: "structured",
        };
      }
    } catch { /* skip malformed */ }
  }

  // 2. Meta tags + heuristic content extraction
  const title =
    $('meta[property="og:title"]').attr("content") ??
    $('meta[name="title"]').attr("content") ??
    $("h1").first().text().trim() ??
    $("title").text().trim();

  const company =
    $('meta[property="og:site_name"]').attr("content") ??
    $('[class*="company"],[class*="employer"],[data-company]').first().text().trim() ??
    "";

  // Remove nav/header/footer/scripts, keep main content
  $("script, style, nav, header, footer, aside, [role=navigation], [role=banner], [role=complementary]").remove();
  const mainContent =
    $("main, article, [role=main], [class*=job-description], [class*=jobDescription], [id*=job-description], [id*=jobDescription]").first().text() ||
    $("body").text();

  const description = mainContent.replace(/\s{3,}/g, "\n\n").trim().slice(0, 20_000);

  return { title: title.slice(0, 200), company: company.slice(0, 200), description, source: "heuristic" };
}
