import { connection } from "next/server";
import { requireUserId } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { handleError } from "@/lib/http";
import { Job } from "@/models/Job";

export async function GET() {
  await connection(); // per-request data: skip build-time prerender
  try {
    const userId = await requireUserId();
    await connectDB();
    const jobs = await Job.find({ userId })
      .select("title company status fit.score fit.verdict createdAt")
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    return Response.json({
      jobs: jobs.map((j) => ({
        id: String(j._id),
        title: j.title,
        company: j.company,
        status: j.status,
        score: j.fit?.score ?? 0,
        verdict: j.fit?.verdict ?? "weak",
        createdAt: j.createdAt,
      })),
    });
  } catch (err) {
    return handleError(err);
  }
}
