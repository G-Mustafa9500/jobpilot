import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

// bcrypt only uses the first 72 bytes, so cap there to avoid silent truncation.
// TODO(human): strengthen this password policy (see Learn by Doing note).
export const passwordSchema = z.string().min(8).max(72);

export const registerSchema = z.object({ email: emailSchema, password: passwordSchema });

// Login must NOT enforce the policy: older accounts may predate a stricter rule.
export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(72) });
