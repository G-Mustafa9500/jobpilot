import { isValidObjectId } from "mongoose";
import { connection, type NextRequest } from "next/server";
import { requireUserId } from "@/lib/auth";
import { readCredentials } from "@/lib/ai/credentials";
import { callModel } from "@/lib/ai/call";
import { extractJson } from "@/lib/ai/json";
import { connectDB } from "@/lib/db";
import { HttpError, handleError } from "@/lib/http";
import { tailorResultSchema } from "@/lib/tailorSchema";
import { Job } from "@/models/Job";
import { Profile } from "@/models/Profile";
import { TAILOR_SYSTEM, buildTailorUser } from "@/prompts/tailorDocuments";
import type { StructuredProfile } from "@/lib/profileSchema";
import type { FitResult } from "@/lib/fitSchema";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  await connection();
  try {
    const userId = await requireUserId();
    const { id } = await ctx.params;
    if (!isValidObjectId(id)) throw new HttpError(404, "Job not found.");
    await connectDB();
    const job = await Job.findOne({ _id: id, userId }, { tailor: 1 }).lean();
    if (!job) throw new HttpError(404, "Job not found.");
    if (!job.tailor) return Response.json({ tailor: null });
    return Response.json({ tailor: job.tailor });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  await connection();
  try {
    const userId = await requireUserId();
    const { id } = await ctx.params;
    if (!isValidObjectId(id)) throw new HttpError(404, "Job not found.");

    const creds = readCredentials(req);

    await connectDB();
    const [job, profileDoc] = await Promise.all([
      Job.findOne({ _id: id, userId }).lean(),
      Profile.findOne({ userId }).lean(),
    ]);
    if (!job) throw new HttpError(404, "Job not found.");
    if (!profileDoc?.structured) throw new HttpError(400, "Complete your profile before generating tailored documents.");

    const profile = profileDoc.structured as StructuredProfile;
    const fit = job.fit as FitResult;

    const userPrompt = buildTailorUser(profile, job.title, job.company, job.description, fit);
    const raw = await callModel(creds, { system: TAILOR_SYSTEM, user: userPrompt, maxTokens: 4000 });
    const json = extractJson(raw);
    const result = tailorResultSchema.parse(json);

    await Job.updateOne({ _id: id, userId }, { $set: { tailor: result } });
    return Response.json({ tailor: result }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
