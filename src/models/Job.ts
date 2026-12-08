import mongoose, { Model, Types } from "mongoose";
import type { FitResult } from "@/lib/fitSchema";
import type { TailorResult } from "@/lib/tailorSchema";
import { JOB_STATUSES, type JobStatus } from "@/lib/jobStatus";

export { JOB_STATUSES } from "@/lib/jobStatus";
export type { JobStatus } from "@/lib/jobStatus";

export type JobDoc = {
  userId: Types.ObjectId;
  title: string;
  company: string;
  url: string;
  description: string;
  fit: FitResult;
  warnings: string[];
  status: JobStatus;
  tailor?: TailorResult;
  interview?: unknown;
  createdAt: Date;
  updatedAt: Date;
};

const jobSchema = new mongoose.Schema<JobDoc>(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, maxlength: 200 },
    company: { type: String, default: "", maxlength: 200 },
    url: { type: String, default: "", maxlength: 500 },
    description: { type: String, required: true, maxlength: 20_000 },
    fit: { type: mongoose.Schema.Types.Mixed, required: true },
    warnings: { type: [String], default: [] },
    status: { type: String, enum: JOB_STATUSES, default: "saved" },
    tailor:    { type: mongoose.Schema.Types.Mixed },
    interview: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true },
);
jobSchema.index({ userId: 1, createdAt: -1 });

export const Job: Model<JobDoc> = (mongoose.models.Job as Model<JobDoc>) || mongoose.model<JobDoc>("Job", jobSchema);
