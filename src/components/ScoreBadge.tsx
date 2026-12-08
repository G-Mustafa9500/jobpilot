import { VERDICT_LABEL, verdictFor, type Verdict } from "@/lib/fitSchema";

const COLORS: Record<Verdict, string> = {
  strong: "bg-emerald-100 text-emerald-800",
  good: "bg-sky-100 text-sky-800",
  stretch: "bg-amber-100 text-amber-800",
  weak: "bg-red-100 text-red-800",
};

export function ScoreBadge({ score }: { score: number }) {
  const verdict = verdictFor(score);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${COLORS[verdict]}`}>
      <span className="font-semibold">{score}</span>
      {VERDICT_LABEL[verdict]}
    </span>
  );
}
