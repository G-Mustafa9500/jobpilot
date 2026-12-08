import mongoose, { Schema, type Document } from "mongoose";

export interface ShareLinkDoc extends Document {
  token: string;
  jobId: mongoose.Types.ObjectId;
  userId: string;
  expiresAt: Date;
  views: number;
}

const ShareLinkSchema = new Schema<ShareLinkDoc>({
  token:     { type: String, required: true, unique: true, index: true },
  jobId:     { type: Schema.Types.ObjectId, ref: "Job", required: true },
  userId:    { type: String, required: true },
  expiresAt: { type: Date, required: true },
  views:     { type: Number, default: 0 },
});

// Auto-delete expired links
ShareLinkSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ShareLink =
  mongoose.models.ShareLink ??
  mongoose.model<ShareLinkDoc>("ShareLink", ShareLinkSchema);
