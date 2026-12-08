import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

// bcrypt only uses the first 72 bytes, so cap there to avoid silent truncation.
// Policy follows NIST 800-63B: favour length over composition rules, block common passwords.
const COMMON_PASSWORDS = new Set([
  "password", "password1", "password123", "123456789", "1234567890", "12345678910",
  "qwertyuiop", "qwerty12345", "iloveyou123", "letmein1234", "welcome1234", "admin12345",
]);

export const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters long.")
  .max(72, "Password must be 72 characters or fewer.")
  .refine((p) => !COMMON_PASSWORDS.has(p.toLowerCase()), "This password is too common. Please choose a different one.");

export const registerSchema = z.object({ email: emailSchema, password: passwordSchema });

// Login must NOT enforce the policy: older accounts may predate a stricter rule.
export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(72) });
