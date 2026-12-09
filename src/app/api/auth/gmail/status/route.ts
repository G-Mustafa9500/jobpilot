import { connection } from "next/server";
import { requireUserId } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { decrypt } from "@/lib/gmailCrypto";
import { handleError } from "@/lib/http";
import { GmailToken } from "@/models/GmailToken";

export async function GET() {
  await connection();
  try {
    const userId = await requireUserId();
    await connectDB();
    const doc = await GmailToken.findOne({ userId }).lean();
    if (!doc) return Response.json({ connected: false });
    return Response.json({ connected: true, email: (doc as { email?: string }).email ?? "" });
  } catch (err) {
    return handleError(err);
  }
}

/** Disconnects Gmail: removes the stored tokens and asks Google to revoke them. */
export async function DELETE() {
  try {
    const userId = await requireUserId();
    await connectDB();
    const doc = await GmailToken.findOneAndDelete({ userId });
    if (doc) {
      try {
        const token = (await decrypt(doc.refreshToken)) || (await decrypt(doc.accessToken));
        await fetch("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        // Best effort: the local tokens are already gone.
      }
    }
    return Response.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
