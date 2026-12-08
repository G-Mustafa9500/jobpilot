import { ZodError } from "zod";

/** An error whose message is safe to show to the user. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const jsonError = (status: number, message: string, details?: unknown) =>
  Response.json({ error: message, ...(details ? { details } : {}) }, { status });

/** Maps thrown errors to safe JSON responses (never leaks internals). */
export function handleError(err: unknown): Response {
  if (err instanceof HttpError) return jsonError(err.status, err.message);
  if (err instanceof ZodError) {
    return jsonError(400, "Invalid input", err.issues.map((i) => ({ path: i.path, message: i.message })));
  }
  if (err instanceof SyntaxError) return jsonError(400, "Malformed JSON body");
  if (typeof err === "object" && err !== null && (err as { code?: number }).code === 11000) {
    return jsonError(409, "Email already registered");
  }
  // Log without leaking potential API keys from request headers
  if (err instanceof Error) {
    console.error("[handleError]", err.name, err.message);
  } else {
    console.error("[handleError] unknown error type");
  }
  return jsonError(500, "Something went wrong");
}
