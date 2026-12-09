import { z } from "zod";

export type Verdict = "strong" | "good" | "stretch" | "weak";

/** The verdict is derived from the score here, never trusted from the model, so labels stay consistent. */
export const verdictFor = (score: number): Verdict =>
  score >= 80 ? "strong" : score >= 65 ? "good" : score >= 45 ? "stretch" : "weak";

export const VERDICT_LABEL: Record<Verdict, string> = {
  strong: "Strong match",
  good: "Good match",
  stretch: "Stretch role",
  weak: "Weak match",
};

const text = (max: number) => z.string().trim().max(max).default("");

/** Points available for each part of the score. They add up to 100. */
export const BREAKDOWN_MAX = { skills: 40, experience: 25, domain: 15, other: 20 } as const;
export type Breakdown = { [K in keyof typeof BREAKDOWN_MAX]: number };

// Clamp instead of rejecting: a model that says 45/40 should not fail the whole analysis.
const part = (max: number) => z.coerce.number().transform((n) => Math.min(max, Math.max(0, Math.round(n))));
const breakdownSchema = z.object({
  skills: part(BREAKDOWN_MAX.skills),
  experience: part(BREAKDOWN_MAX.experience),
  domain: part(BREAKDOWN_MAX.domain),
  other: part(BREAKDOWN_MAX.other),
});

/**
 * The score is computed here from the model's per-part points, not trusted as one number from the model.
 * If the model omitted or garbled the breakdown, fall back to its overall score; null if it gave neither.
 */
export function finalScore(out: { score?: number; breakdown?: Breakdown }): number | null {
  if (out.breakdown) {
    const b = out.breakdown;
    return b.skills + b.experience + b.domain + b.other;
  }
  return out.score === undefined || Number.isNaN(out.score) ? null : Math.round(out.score);
}

// What the model returns. Lenient on purpose (coerce, defaults) because models are imperfect.
export const fitModelOutputSchema = z.object({
  jobTitle: text(200),
  company: text(200),
  score: z.coerce.number().min(0).max(100).optional(),
  breakdown: breakdownSchema.optional().catch(undefined),
  summary: text(1200),
  strengths: z.array(z.object({ point: text(300), evidence: text(500) })).max(8).default([]),
  gaps: z
    .array(
      z.object({
        requirement: text(300),
        severity: z.enum(["critical", "minor"]).catch("minor"),
        advice: text(500),
      }),
    )
    .max(10)
    .default([]),
  keywordsMatched: z.array(z.string().trim().max(60)).max(30).default([]),
  keywordsMissing: z.array(z.string().trim().max(60)).max(30).default([]),
});
export type FitModelOutput = z.infer<typeof fitModelOutputSchema>;

export type FitResult = Omit<FitModelOutput, "jobTitle" | "company" | "score" | "breakdown"> & {
  score: number;
  breakdown?: Breakdown;
  verdict: Verdict;
};

export const analyzeJobSchema = z.object({
  title: z.string().trim().max(200).optional(),
  company: z.string().trim().max(200).optional(),
  url: z
    .string()
    .trim()
    .max(500)
    .refine((u) => u === "" || /^https?:\/\//i.test(u), "The job link must start with http:// or https://")
    .optional(),
  description: z
    .string()
    .trim()
    .min(100, "Please paste the full job description (at least a few sentences).")
    .max(20_000, "This job description is too long. Please paste the main sections only."),
});
