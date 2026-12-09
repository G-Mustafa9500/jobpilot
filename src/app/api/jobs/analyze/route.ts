import { requireUserId } from "@/lib/auth";
import { callModel } from "@/lib/ai/call";
import { readCredentials } from "@/lib/ai/credentials";
import { extractJson } from "@/lib/ai/json";
import { connectDB } from "@/lib/db";
import { analyzeJobSchema, finalScore, fitModelOutputSchema, verdictFor, type FitResult } from "@/lib/fitSchema";
import { HttpError, handleError } from "@/lib/http";
import { cleanJobText } from "@/lib/jobText";
import { structuredProfileSchema } from "@/lib/profileSchema";
import { Job } from "@/models/Job";
import { Profile } from "@/models/Profile";
import { EVALUATE_FIT_SYSTEM, buildEvaluateFitUser } from "@/prompts/evaluateFit";

const MAX_JOBS_PER_USER = 200; // keeps the free database tier healthy

/** Scores the user's saved profile against a pasted job posting and saves the result. */
export async function POST(request: Request) {
  try {
    const userId = await requireUserId();
    const creds = readCredentials(request);
    const input = analyzeJobSchema.parse(await request.json());

    await connectDB();
    const profileDoc = await Profile.findOne({ userId }).lean();
    const profile = structuredProfileSchema.safeParse(profileDoc?.structured);
    if (!profile.success || (profile.data.experience.length === 0 && profile.data.skills.length === 0)) {
      throw new HttpError(400, "Please create and save your profile before analyzing a job.");
    }
    if ((await Job.countDocuments({ userId })) >= MAX_JOBS_PER_USER) {
      throw new HttpError(400, "You have reached the limit of 200 saved jobs. Please delete some to add more.");
    }

    const { text, warnings } = cleanJobText(input.description);
    const reply = await callModel(creds, {
      system: EVALUATE_FIT_SYSTEM,
      user: buildEvaluateFitUser(profile.data, text),
      maxTokens: 3000,
      temperature: 0.2, // consistent scores: the same job should not swing between runs
    });

    let parsed: unknown;
    try {
      parsed = extractJson(reply);
    } catch {
      throw new HttpError(502, "The AI reply could not be read. Please try again, or switch to a stronger model in Settings.");
    }
    const out = fitModelOutputSchema.safeParse(parsed);
    if (!out.success) {
      throw new HttpError(502, "The AI reply had an unexpected format. Please try again, or switch to a stronger model in Settings.");
    }

    const { jobTitle, company, score: _modelScore, ...rest } = out.data;
    void _modelScore;
    const score = finalScore(out.data);
    if (score === null) {
      throw new HttpError(502, "The AI reply had no score. Please try again, or switch to a stronger model in Settings.");
    }
    const fit: FitResult = { ...rest, score, verdict: verdictFor(score) };

    const job = await Job.create({
      userId,
      title: input.title || jobTitle || "Untitled role",
      company: input.company || company,
      url: input.url ?? "",
      description: text,
      fit,
      warnings,
    });
    return Response.json({ id: job.id }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
