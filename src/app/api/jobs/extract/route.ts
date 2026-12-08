import { z } from "zod";
import { type NextRequest } from "next/server";
import { requireUserId } from "@/lib/auth";
import { handleError } from "@/lib/http";
import { fetchJobPage, extractJobFromHtml } from "@/lib/urlExtract";

const schema = z.object({
  url: z.string().url().max(2000),
});

export async function POST(req: NextRequest) {
  try {
    await requireUserId();
    const { url } = schema.parse(await req.json());

    const html = await fetchJobPage(url);
    const job = extractJobFromHtml(html);

    return Response.json({ job });
  } catch (err) {
    return handleError(err);
  }
}
