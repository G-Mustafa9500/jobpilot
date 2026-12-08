import "server-only";
import { z } from "zod";
import { PROVIDER_IDS } from "./providers";
import type { Credentials } from "./call";

const headerSchema = z.object({
  provider: z.enum(PROVIDER_IDS),
  apiKey: z.string().trim().min(8, "API key is missing or too short.").max(400),
  model: z.string().trim().min(1, "Model name is missing.").max(120).regex(/^[\w.:\/\-]+$/, "Model name contains invalid characters."),
});

/**
 * Reads the user's key from request headers. The key is used for this request only:
 * it is never stored, never logged and never returned in a response.
 */
export function readCredentials(request: Request): Credentials {
  return headerSchema.parse({
    provider: request.headers.get("x-ai-provider"),
    apiKey: request.headers.get("x-ai-key"),
    model: request.headers.get("x-ai-model"),
  });
}
