import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { callModel } from "@/lib/ai/call";
import { readCredentials } from "@/lib/ai/credentials";
import { extractJson } from "@/lib/ai/json";
import { handleError, jsonError } from "@/lib/http";
import { MAX_CV_CHARS, structuredProfileSchema } from "@/lib/profileSchema";
import { PARSE_CV_SYSTEM, buildParseCvUser } from "@/prompts/parseCv";

const bodySchema = z.object({
  cv: z.string().trim().min(50, "Please paste your full CV (at least a few lines).").max(MAX_CV_CHARS, "This CV is too long."),
});

/** Turns pasted CV text into a structured profile for the user to review. Nothing is saved here. */
export async function POST(request: Request) {
  try {
    await requireUserId();
    const creds = readCredentials(request);
    const { cv } = bodySchema.parse(await request.json());

    const reply = await callModel(creds, { system: PARSE_CV_SYSTEM, user: buildParseCvUser(cv), maxTokens: 4000 });

    let parsed: unknown;
    try {
      parsed = extractJson(reply);
    } catch {
      return jsonError(502, "The AI reply could not be read. Please try again, or switch to a stronger model in Settings.");
    }
    const result = structuredProfileSchema.safeParse(parsed);
    if (!result.success) {
      return jsonError(502, "The AI reply had an unexpected format. Please try again, or switch to a stronger model in Settings.");
    }
    return Response.json({ structured: result.data });
  } catch (err) {
    return handleError(err);
  }
}
