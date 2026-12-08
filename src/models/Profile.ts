import mongoose, { Model, Types } from "mongoose";
import type { StructuredProfile } from "@/lib/profileSchema";

export type ProfileDoc = {
  userId: Types.ObjectId;
  rawCv: string;
  structured: StructuredProfile;
  updatedAt: Date;
};

const profileSchema = new mongoose.Schema<ProfileDoc>(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    rawCv: { type: String, default: "", maxlength: 40_000 },
    structured: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: true } },
);

export const Profile: Model<ProfileDoc> =
  (mongoose.models.Profile as Model<ProfileDoc>) || mongoose.model<ProfileDoc>("Profile", profileSchema);
