import { NextRequest } from "next/server";
import { connection } from "next/server";
import { requireUserId } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Job } from "@/models/Job";
import { readCredentials } from "@/lib/ai/credentials";
import { callModel } from "@/lib/ai/call";
import { HttpError, handleError } from "@/lib/http";
import mongoose from "mongoose";
import { z } from "zod";

type Ctx = { params: Promise<{ id: string }> };

const qaSchema = z.array(z.object({
  question: z.string(),
  answer:   z.string(),
  tip:      z.string(),
}));

const SYSTEM = `You are an expert interview coach. Given a job description and candidate profile, generate 8 realistic interview questions and strong STAR-format model answers. Return ONLY valid JSON array: [{question, answer, tip}]. No markdown, no prose outside JSON.`;

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    await connection();
    const userId = await requireUserId();
    const { id } = await ctx.params;
    if (!mongoose.Types.ObjectId.isValid(id)) throw new HttpError(400, "Invalid id.");

    await connectDB();
    const job = await Job.findOne({ _id: id, userId }).lean();
    if (!job) throw new HttpError(404, "Job not found.");

    const j = job as Record<string, unknown>;
    if (j.interview) return Response.json({ interview: j.interview });
    return Response.json({ interview: null });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    await connection();
    const userId = await requireUserId();
    const { id } = await ctx.params;
    if (!mongoose.Types.ObjectId.isValid(id)) throw new HttpError(400, "Invalid id.");

    await connectDB();
    const job = await Job.findOne({ _id: id, userId }).lean();
    if (!job) throw new HttpError(404, "Job not found.");

    const creds = readCredentials(req);
    const j = job as Record<string, unknown>;

    const userPrompt = `Job title: ${j.title}\nCompany: ${j.company}\nJob description:\n${String(j.description ?? "").slice(0, 3000)}\n\nFit score: ${(j.fit as Record<string,unknown>)?.score ?? "N/A"}\n\nGenerate 8 interview Q&A pairs.`;

    const raw = await callModel(creds, { system: SYSTEM, user: userPrompt, maxTokens: 3000 });

    let qa: z.infer<typeof qaSchema>;
    try {
      const jsonMatch = raw.match(/\[[\s\S]*\]/);
      qa = qaSchema.parse(JSON.parse(jsonMatch?.[0] ?? raw));
    } catch {
      throw new HttpError(502, "AI returned invalid format. Try again.");
    }

    await Job.updateOne({ _id: id, userId }, { $set: { interview: qa } });
    return Response.json({ interview: qa });
  } catch (err) {
    return handleError(err);
  }
}
