import mongoose, { Schema, type Document } from "mongoose";

export interface ApplicationDoc extends Document {
  userId: string;
  jobId: mongoose.Types.ObjectId;
  status: "filled" | "submitted" | "failed" | "skipped";
  mode: "fill" | "auto";
  appliedAt: Date;
  errorMessage?: string;
}

const ApplicationSchema = new Schema<ApplicationDoc>({
  userId:       { type: String, required: true, index: true },
  jobId:        { type: Schema.Types.ObjectId, ref: "Job", required: true },
  status:       { type: String, enum: ["filled", "submitted", "failed", "skipped"], required: true },
  mode:         { type: String, enum: ["fill", "auto"], required: true },
  appliedAt:    { type: Date, default: Date.now },
  errorMessage: { type: String },
});

export const Application =
  mongoose.models.Application ??
  mongoose.model<ApplicationDoc>("Application", ApplicationSchema);
