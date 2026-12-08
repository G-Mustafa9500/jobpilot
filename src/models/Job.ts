import mongoose, { Model, Types } from "mongoose";
import type { FitResult } from "@/lib/fitSchema";

export const JOB_STATUSES = ["saved", "applied", "interview", "offer", "rejected"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export type JobDoc = {
  userId: Types.ObjectId;
  title: string;
  company: string;
  url: string;
  description: string;
  fit: FitResult;
  warnings: string[];
  status: JobStatus;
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
  },
  { timestamps: true },
);
jobSchema.index({ userId: 1, createdAt: -1 });

export const Job: Model<JobDoc> = (mongoose.models.Job as Model<JobDoc>) || mongoose.model<JobDoc>("Job", jobSchema);
