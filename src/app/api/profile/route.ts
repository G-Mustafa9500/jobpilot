import { connection } from "next/server";
import { requireUserId } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { handleError } from "@/lib/http";
import { saveProfileSchema } from "@/lib/profileSchema";
import { Profile } from "@/models/Profile";

export async function GET() {
  await connection(); // per-request data: skip build-time prerender
  try {
    const userId = await requireUserId();
    await connectDB();
    const profile = await Profile.findOne({ userId }).lean();
    if (!profile) return Response.json({ profile: null });
    return Response.json({
      profile: { rawCv: profile.rawCv, structured: profile.structured, updatedAt: profile.updatedAt },
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function PUT(request: Request) {
  try {
    const userId = await requireUserId();
    const { rawCv, structured } = saveProfileSchema.parse(await request.json());
    await connectDB();
    await Profile.findOneAndUpdate({ userId }, { rawCv, structured }, { upsert: true, new: true, setDefaultsOnInsert: true });
    return Response.json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
