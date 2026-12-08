import { connection } from "next/server";
import { connectDB } from "@/lib/db";
import { getSessionUserId } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/http";
import { User } from "@/models/User";

export async function GET() {
  await connection(); // per-request data: skip build-time prerender
  try {
    const userId = await getSessionUserId();
    if (!userId) return jsonError(401, "Not signed in");
    await connectDB();
    const user = await User.findById(userId);
    if (!user) return jsonError(401, "Not signed in");
    return Response.json({ user: { id: user.id, email: user.email } });
  } catch (err) {
    return handleError(err);
  }
}
