import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { connection, type NextRequest } from "next/server";
import { requireUserId } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { HttpError, handleError } from "@/lib/http";
import { Job, JOB_STATUSES } from "@/models/Job";

type Ctx = { params: Promise<{ id: string }> };

async function ownedId(ctx: Ctx): Promise<string> {
  const { id } = await ctx.params;
  if (!isValidObjectId(id)) throw new HttpError(404, "Job not found.");
  return id;
}

export async function GET(_req: NextRequest, ctx: Ctx) {
  await connection();
  try {
    const userId = await requireUserId();
    const id = await ownedId(ctx);
    await connectDB();
    const job = await Job.findOne({ _id: id, userId }).lean();
    if (!job) throw new HttpError(404, "Job not found.");
    return Response.json({
      job: {
        id: String(job._id),
        title: job.title,
        company: job.company,
        url: job.url,
        description: job.description,
        fit: job.fit,
        warnings: job.warnings,
        status: job.status,
        createdAt: job.createdAt,
      },
    });
  } catch (err) {
    return handleError(err);
  }
}

const patchSchema = z.object({ status: z.enum(JOB_STATUSES) });

export async function PATCH(req: NextRequest, ctx: Ctx) {
  await connection();
  try {
    const userId = await requireUserId();
    const id = await ownedId(ctx);
    const body = patchSchema.parse(await req.json());
    await connectDB();
    const res = await Job.updateOne({ _id: id, userId }, { $set: { status: body.status } });
    if (res.matchedCount === 0) throw new HttpError(404, "Job not found.");
    return Response.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  try {
    const userId = await requireUserId();
    const id = await ownedId(ctx);
    await connectDB();
    const res = await Job.deleteOne({ _id: id, userId });
    if (res.deletedCount === 0) throw new HttpError(404, "Job not found.");
    return Response.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
