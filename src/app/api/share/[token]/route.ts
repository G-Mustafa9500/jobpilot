import { NextRequest } from "next/server";
import { connection } from "next/server";
import { connectDB } from "@/lib/db";
import { ShareLink } from "@/models/ShareLink";
import { Job } from "@/models/Job";

type Ctx = { params: Promise<{ token: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  await connection();
  const { token } = await ctx.params;

  await connectDB();
  const link = await ShareLink.findOne({ token, expiresAt: { $gt: new Date() } });
  if (!link) return Response.json({ error: "Link not found or expired." }, { status: 404 });

  // Increment view counter
  await ShareLink.updateOne({ _id: link._id }, { $inc: { views: 1 } });

  const job = await Job.findById(link.jobId).lean();
  if (!job) return Response.json({ error: "Job not found." }, { status: 404 });

  // Return only public-safe fields — no userId
  const j = job as Record<string, unknown>;
  return Response.json({
    job: {
      title:       j.title,
      company:     j.company,
      url:         j.url,
      description: typeof j.description === "string" ? j.description.slice(0, 5000) : j.description,
      fit:         j.fit,
      createdAt:   j.createdAt,
    },
    expiresAt: link.expiresAt,
    views:     link.views + 1,
  });
}
