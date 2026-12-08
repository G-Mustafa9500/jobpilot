import { z } from "zod";

const short = z.string().trim().max(300).default("");

export const structuredProfileSchema = z.object({
  fullName: short,
  headline: short,
  summary: z.string().trim().max(3000).default(""),
  contact: z
    .object({
      email: short,
      phone: short,
      location: short,
      links: z.array(z.string().trim().max(300)).max(10).default([]),
    })
    .default({ email: "", phone: "", location: "", links: [] }),
  experience: z
    .array(
      z.object({
        company: short,
        title: short,
        location: short,
        start: short,
        end: short,
        bullets: z.array(z.string().trim().max(1000)).max(20).default([]),
      }),
    )
    .max(30)
    .default([]),
  education: z
    .array(z.object({ institution: short, degree: short, start: short, end: short }))
    .max(10)
    .default([]),
  skills: z.array(z.string().trim().max(100)).max(80).default([]),
});

export type StructuredProfile = z.infer<typeof structuredProfileSchema>;

export const MAX_CV_CHARS = 40_000;
export const saveProfileSchema = z.object({
  rawCv: z.string().max(MAX_CV_CHARS),
  structured: structuredProfileSchema,
});
