import { connection } from "next/server";
import { requireUserId } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { GmailToken } from "@/models/GmailToken";

export async function GET() {
  await connection();
  const userId = await requireUserId();
  await connectDB();
  const doc = await GmailToken.findOne({ userId }).lean();
  if (!doc) return Response.json({ connected: false });
  return Response.json({ connected: true, email: (doc as { email?: string }).email ?? "" });
}
