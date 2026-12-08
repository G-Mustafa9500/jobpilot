import { requireUserId } from "@/lib/auth";
import { callModel } from "@/lib/ai/call";
import { readCredentials } from "@/lib/ai/credentials";
import { handleError } from "@/lib/http";

/** Verifies the user's provider, key and model with a tiny request. */
export async function POST(request: Request) {
  try {
    await requireUserId();
    const creds = readCredentials(request);
    await callModel(creds, {
      system: "You are a connectivity check. Reply with the single word: ok",
      user: "ping",
      maxTokens: 16,
    });
    return Response.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
