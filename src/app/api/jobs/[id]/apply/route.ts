import { NextRequest } from "next/server";
import { connection } from "next/server";
import { requireUserId } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Job } from "@/models/Job";
import { Application } from "@/models/Application";
import { checkRules, parseRules } from "@/lib/applyEngine";
import { HttpError } from "@/lib/http";
import mongoose from "mongoose";

type Ctx = { params: Promise<{ id: string }> };

async function ownedId(ctx: Ctx, userId: string) {
  const { id } = await ctx.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw new HttpError(400, "Invalid id.");
  return id;
}

// GET — application history for this job
export async function GET(_req: NextRequest, ctx: Ctx) {
  await connection();
  const userId = await requireUserId();
  const id = await ownedId(ctx, userId);
  await connectDB();

  const apps = await Application.find({ userId, jobId: id })
    .sort({ appliedAt: -1 })
    .lean();

  return Response.json({ applications: apps });
}

// POST — run rules check and record an application attempt
export async function POST(req: NextRequest, ctx: Ctx) {
  await connection();
  const userId = await requireUserId();
  const id = await ownedId(ctx, userId);
  await connectDB();

  const job = await Job.findOne({ _id: id, userId }).lean();
  if (!job) throw new HttpError(404, "Job not found.");

  const body = await req.json().catch(() => ({}));
  const rules = parseRules(body.rules ?? {});

  const { pass, reasons } = await checkRules(job as Parameters<typeof checkRules>[0], rules, userId);

  if (!pass && !body.force) {
    return Response.json({ ok: false, blocked: true, reasons }, { status: 422 });
  }

  const mode: "fill" | "auto" = rules.mode;
  const status = body.submitted ? "submitted" : "filled";

  const app = await Application.create({
    userId,
    jobId: id,
    status,
    mode,
    appliedAt: new Date(),
  });

  // Auto-move kanban card to "applied"
  if (status === "submitted" || status === "filled") {
    await Job.updateOne({ _id: id, userId }, { $set: { status: "applied" } });
  }

  return Response.json({ ok: true, applicationId: app._id, reasons });
}
