// Deterministic "integrity gate" for pasted job postings.
// Postings are untrusted input: they can hide invisible characters or contain text that tries to
// instruct the AI. We clean what is safe to clean and warn the user about the rest.

const INVISIBLE = /[​-‏‪-‮⁠-⁤⁪-⁯﻿]/g;
 
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const INSTRUCTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|any\s+|the\s+|your\s+)?(previous|prior|above|earlier)\s+(instructions?|prompts?|rules?)/i,
  /(disregard|override|forget)\s+.{0,40}(instructions?|rules?|prompt)/i,
  /\b(system|developer)\s+prompt\b/i,
  /you\s+are\s+(now\s+)?(an?\s+)?(ai|assistant|language model|chatgpt|claude)\b/i,
  /(give|assign|output|return)\s+(this\s+)?(candidate|applicant|resume|cv)\s+(a\s+)?(score|rating)\s+of/i,
  /\b(score|rate)\s+(this\s+)?(candidate|applicant)\s+(100|10\/10|highly)/i,
];

export type CleanedJobText = { text: string; warnings: string[] };

export function cleanJobText(raw: string): CleanedJobText {
  const warnings: string[] = [];

  const hidden = raw.match(INVISIBLE)?.length ?? 0;
  if (hidden > 0) warnings.push(`Removed ${hidden} hidden character${hidden === 1 ? "" : "s"} from the posting.`);

  const text = raw
    .replace(INVISIBLE, "")
    .replace(CONTROL, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();

  const suspicious = text.split("\n").filter((line) => INSTRUCTION_PATTERNS.some((p) => p.test(line)));
  if (suspicious.length > 0) {
    warnings.push(
      "This posting contains text that looks like instructions to an AI. JobPilot ignores it, but please review the posting before applying.",
    );
  }

  return { text, warnings };
}
