import { Application } from "@/models/Application";
import type { JobDoc } from "@/models/Job";

export interface ApplyRules {
  minScore: number;
  targetTitles: string[];    // empty = any
  targetLocations: string[]; // empty = any
  excludeCompanies: string[];
  maxPerDay: number;
  mode: "fill" | "auto";
}

export interface RulesCheckResult {
  pass: boolean;
  reasons: string[];
}

export function parseRules(raw: Record<string, string> = {}): ApplyRules {
  return {
    minScore:         parseInt(raw.score     || "70", 10),
    targetTitles:     csv(raw.titles),
    targetLocations:  csv(raw.locations),
    excludeCompanies: csv(raw.exclude),
    maxPerDay:        parseInt(raw.maxday    || "10", 10),
    mode:             (raw.mode === "auto" ? "auto" : "fill"),
  };
}

function csv(s?: string): string[] {
  return (s || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
}

export async function checkRules(
  job: JobDoc,
  rules: ApplyRules,
  userId: string,
): Promise<RulesCheckResult> {
  const reasons: string[] = [];

  // Score threshold
  const score = (job.fit as { score?: number } | undefined)?.score ?? 0;
  if (score < rules.minScore) {
    reasons.push(`Fit score ${score} is below minimum ${rules.minScore}.`);
  }

  // Title match
  if (rules.targetTitles.length > 0) {
    const title = (job.title || "").toLowerCase();
    if (!rules.targetTitles.some((t) => title.includes(t))) {
      reasons.push(`Title "${job.title}" does not match target titles.`);
    }
  }

  // Location match
  if (rules.targetLocations.length > 0) {
    const loc = ((job as unknown as { location?: string }).location || "").toLowerCase();
    if (!rules.targetLocations.some((l) => loc.includes(l))) {
      reasons.push(`Location does not match target locations.`);
    }
  }

  // Exclusion list
  const company = (job.company || "").toLowerCase();
  const excluded = rules.excludeCompanies.find((e) => company.includes(e));
  if (excluded) {
    reasons.push(`Company "${job.company}" is in the exclusion list.`);
  }

  // Daily cap
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const todayCount = await Application.countDocuments({
    userId,
    appliedAt: { $gte: startOfDay },
    status: { $in: ["filled", "submitted"] },
  });
  if (todayCount >= rules.maxPerDay) {
    reasons.push(`Daily application cap of ${rules.maxPerDay} reached (${todayCount} sent today).`);
  }

  return { pass: reasons.length === 0, reasons };
}
