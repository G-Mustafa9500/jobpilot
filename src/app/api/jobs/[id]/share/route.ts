import { NextRequest } from "next/server";
import { connection } from "next/server";
import { requireUserId } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Job } from "@/models/Job";
import { ShareLink } from "@/models/ShareLink";
import { randomBytes } from "crypto";
import mongoose from "mongoose";

type Ctx = { params: Promise<{ id: string }> };

// GET — return existing share link for this job (if any)
export async function GET(_req: NextRequest, ctx: Ctx) {
  await connection();
  const userId = await requireUserId();
  const { id } = await ctx.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return Response.json({ error: "Invalid id." }, { status: 400 });

  await connectDB();
  const link = await ShareLink.findOne({ jobId: id, userId, expiresAt: { $gt: new Date() } }).lean();
  return Response.json({ token: (link as { token?: string } | null)?.token ?? null });
}

// POST — create (or refresh) a share link, 7-day expiry
export async function POST(_req: NextRequest, ctx: Ctx) {
  await connection();
  const userId = await requireUserId();
  const { id } = await ctx.params;
  if (!mongoose.Types.ObjectId.isValid(id)) return Response.json({ error: "Invalid id." }, { status: 400 });

  await connectDB();
  const job = await Job.findOne({ _id: id, userId }).lean();
  if (!job) return Response.json({ error: "Job not found." }, { status: 404 });

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

  await ShareLink.findOneAndDelete({ jobId: id, userId }); // revoke old
  await ShareLink.create({ token, jobId: id, userId, expiresAt });

  return Response.json({ token });
}
