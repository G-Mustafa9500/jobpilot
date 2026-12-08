import { NextRequest } from "next/server";
import { connection } from "next/server";
import { requireUserId } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Job } from "@/models/Job";
import { fetchEmailsForCompany } from "@/lib/gmailSync";
import { handleError } from "@/lib/http";
import mongoose from "mongoose";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    await connection();
    const userId = await requireUserId();
    const { id } = await ctx.params;
    if (!mongoose.Types.ObjectId.isValid(id)) return Response.json({ error: "Invalid id." }, { status: 400 });

    await connectDB();
    const job = await Job.findOne({ _id: id, userId }).lean();
    if (!job) return Response.json({ error: "Not found." }, { status: 404 });

    const company: string = (job as unknown as { company?: string }).company ?? "";
    if (!company) return Response.json({ emails: [] });

    const emails = await fetchEmailsForCompany(userId, company);

    // Auto-update job status if a clear signal found
    const topSignal = emails.find((e) => e.detectedStatus);
    if (topSignal?.detectedStatus) {
      const currentStatus = (job as unknown as { status?: string }).status;
      const priority: Record<string, number> = { saved: 0, applied: 1, interview: 2, offer: 3, rejected: 1 };
      const newStatus = topSignal.detectedStatus;
      if ((priority[newStatus] ?? 0) > (priority[currentStatus ?? "saved"] ?? 0) || newStatus === "rejected") {
        await Job.updateOne({ _id: id, userId }, { $set: { status: newStatus } });
      }
    }

    return Response.json({ emails });
  } catch (err) {
    return handleError(err);
  }
}
