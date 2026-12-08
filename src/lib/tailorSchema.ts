import { z } from "zod";

export const tailoredCvSchema = z.object({
  summary: z.string().min(1).describe("2-4 sentence professional summary tailored to this role"),
  experienceHighlights: z.array(
    z.object({
      role: z.string(),
      company: z.string(),
      bullets: z.array(z.string().min(1)).min(1).max(5),
    })
  ).describe("Existing experience entries re-worded to match the job's language and priorities"),
  skillsToEmphasise: z.array(z.string()).min(1).max(15).describe("Skills from the profile most relevant to this job, in priority order"),
  skillsToDeemphasise: z.array(z.string()).max(10).describe("Skills from the profile that are off-topic for this role"),
  keywordsAdded: z.array(z.string()).describe("Job keywords woven in that were previously absent or weak"),
  tailoringNotes: z.string().describe("Brief explanation of the main changes made and why"),
});

export type TailoredCv = z.infer<typeof tailoredCvSchema>;

export const coverLetterSchema = z.object({
  subject: z.string().describe("Email subject line"),
  body: z.string().min(100).describe("Full cover letter body, 3-5 paragraphs, plain text"),
  toneNotes: z.string().describe("One sentence on the tone chosen and why it fits this company"),
});

export type CoverLetter = z.infer<typeof coverLetterSchema>;

export const tailorResultSchema = z.object({
  tailoredCv: tailoredCvSchema,
  coverLetter: coverLetterSchema,
});

export type TailorResult = z.infer<typeof tailorResultSchema>;
