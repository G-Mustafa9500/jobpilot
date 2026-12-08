import mongoose, { Schema, type Document } from "mongoose";

export interface GmailTokenDoc extends Document {
  userId: string;
  accessToken: string;   // encrypted
  refreshToken: string;  // encrypted
  expiresAt: Date;
  email: string;
}

const GmailTokenSchema = new Schema<GmailTokenDoc>({
  userId:       { type: String, required: true, unique: true },
  accessToken:  { type: String, required: true },
  refreshToken: { type: String, required: true },
  expiresAt:    { type: Date,   required: true },
  email:        { type: String, default: "" },
});

export const GmailToken =
  mongoose.models.GmailToken ??
  mongoose.model<GmailTokenDoc>("GmailToken", GmailTokenSchema);
