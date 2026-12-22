import { connection, type NextRequest } from "next/server";
import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { readCredentials } from "@/lib/ai/credentials";
import { callModel } from "@/lib/ai/call";
import { extractJson } from "@/lib/ai/json";
import { connectDB } from "@/lib/db";
import { HttpError, handleError } from "@/lib/http";
import { Profile } from "@/models/Profile";
import { LEAD_PITCH_SYSTEM, buildLeadPitchUser } from "@/prompts/leadPitch";
import { structuredProfileSchema } from "@/lib/profileSchema";

const bodySchema = z.object({
  post: z.string().trim().min(20, "The post text is too short.").max(6000),
  source: z.string().trim().max(40).default(""),
  author: z.string().trim().max(80).default(""),
  offer: z.string().trim().max(600).default(""),
});

const outSchema = z.object({ pitch: z.string().trim().min(20).max(2000) });

// Plain text only, and nothing that looks like an unfilled template.
const clean = (s: string) => s.replace(/[<>]/g, "").replace(/\*\*|__|`/g, "").trim();

/** Drafts a short first message to someone who posted that they need a developer. Nothing is sent. */
export async function POST(req: NextRequest) {
  await connection();
  try {
    const userId = await requireUserId();
    const input = bodySchema.parse(await req.json());
    const creds = readCredentials(req);

    await connectDB();
    const profileDoc = await Profile.findOne({ userId }).lean();
    const profile = structuredProfileSchema.safeParse(profileDoc?.structured);
    if (!profile.success) throw new HttpError(400, "Complete your profile first.");

    const raw = await callModel(creds, {
      system: LEAD_PITCH_SYSTEM,
      user: buildLeadPitchUser(profile.data, input),
      maxTokens: 800,
      temperature: 0.5,
    });
    let parsed: z.infer<typeof outSchema>;
    try {
      parsed = outSchema.parse(extractJson(raw));
    } catch {
      throw new HttpError(502, "The AI reply could not be read. Please try again.");
    }
    return Response.json({ pitch: clean(parsed.pitch) });
  } catch (err) {
    return handleError(err);
  }
}
