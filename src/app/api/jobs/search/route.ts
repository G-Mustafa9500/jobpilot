import { z } from "zod";
import { type NextRequest } from "next/server";
import { requireUserId } from "@/lib/auth";
import { handleError } from "@/lib/http";

const schema = z.object({
  query: z.string().min(1).max(200),
  location: z.string().max(100).optional(),
  remote: z.boolean().optional(),
});

export type JobSearchResult = {
  id: string;
  title: string;
  company: string;
  location: string;
  url: string;
  postedAt: string;
  source: string;
};

async function searchRemotive(query: string): Promise<JobSearchResult[]> {
  const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}&limit=20`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return [];
  const data = await res.json() as { jobs?: Array<{ id: number; title: string; company_name: string; candidate_required_location: string; url: string; publication_date: string }> };
  return (data.jobs ?? []).map((j) => ({
    id: `remotive-${j.id}`,
    title: j.title,
    company: j.company_name,
    location: j.candidate_required_location || "Remote",
    url: j.url,
    postedAt: j.publication_date,
    source: "Remotive",
  }));
}

async function searchArbeitnow(query: string): Promise<JobSearchResult[]> {
  const url = `https://www.arbeitnow.com/api/job-board-api?search=${encodeURIComponent(query)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return [];
  const data = await res.json() as { data?: Array<{ slug: string; title: string; company_name: string; location: string; url: string; created_at: number }> };
  return (data.data ?? []).slice(0, 20).map((j) => ({
    id: `arbeitnow-${j.slug}`,
    title: j.title,
    company: j.company_name,
    location: j.location,
    url: j.url,
    postedAt: new Date(j.created_at * 1000).toISOString(),
    source: "Arbeitnow",
  }));
}

export async function GET(req: NextRequest) {
  try {
    await requireUserId();
    const params = Object.fromEntries(req.nextUrl.searchParams);
    const { query, remote } = schema.parse({
      query: params.query,
      location: params.location,
      remote: params.remote === "true",
    });

    // Run both sources in parallel; ignore individual failures
    const [remotive, arbeitnow] = await Promise.allSettled([
      searchRemotive(query + (remote ? " remote" : "")),
      searchArbeitnow(query),
    ]);

    const results: JobSearchResult[] = [
      ...(remotive.status === "fulfilled" ? remotive.value : []),
      ...(arbeitnow.status === "fulfilled" ? arbeitnow.value : []),
    ];

    // Deduplicate by title+company
    const seen = new Set<string>();
    const unique = results.filter((r) => {
      const key = `${r.title.toLowerCase()}|${r.company.toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    return Response.json({ results: unique });
  } catch (err) {
    return handleError(err);
  }
}
