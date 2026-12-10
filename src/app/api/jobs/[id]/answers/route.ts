import { isValidObjectId } from "mongoose";
import { connection, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { readCredentials } from "@/lib/ai/credentials";
import { callModel } from "@/lib/ai/call";
import { extractJson } from "@/lib/ai/json";
import { connectDB } from "@/lib/db";
import { HttpError, handleError } from "@/lib/http";
import { Job } from "@/models/Job";
import { Profile } from "@/models/Profile";
import { ANSWERS_SYSTEM, buildAnswersUser } from "@/prompts/formAnswers";
import type { StructuredProfile } from "@/lib/profileSchema";

type Ctx = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  questions: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(40),
        label: z.string().trim().min(1).max(400),
        type: z.enum(["text", "textarea", "choice"]),
        options: z.array(z.string().trim().max(200)).max(80).optional(),
      }),
    )
    .min(1)
    .max(25),
});

const outSchema = z.object({ answers: z.record(z.string(), z.string().max(4000)) });

export async function POST(req: NextRequest, ctx: Ctx) {
  await connection();
  try {
    const userId = await requireUserId();
    const { id } = await ctx.params;
    if (!isValidObjectId(id)) throw new HttpError(404, "Job not found.");
    const { questions } = bodySchema.parse(await req.json());
    const creds = readCredentials(req);

    await connectDB();
    const [job, profileDoc] = await Promise.all([
      Job.findOne({ _id: id, userId }).lean(),
      Profile.findOne({ userId }).lean(),
    ]);
    if (!job) throw new HttpError(404, "Job not found.");
    if (!profileDoc?.structured) throw new HttpError(400, "Complete your profile first.");

    const raw = await callModel(creds, {
      system: ANSWERS_SYSTEM,
      user: buildAnswersUser(profileDoc.structured as StructuredProfile, { title: job.title, company: job.company, description: job.description }, questions),
      maxTokens: 3000,
    });
    const parsed = outSchema.parse(extractJson(raw));

    // Keep only answers for asked questions; a choice answer must be one of its options.
    const answers: Record<string, string> = {};
    for (const q of questions) {
      const a = (parsed.answers[q.id] ?? "").trim();
      if (!a) continue;
      if (q.type === "choice" && !(q.options ?? []).includes(a)) continue;
      answers[q.id] = a;
    }
    return Response.json({ answers });
  } catch (err) {
    return handleError(err);
  }
}
