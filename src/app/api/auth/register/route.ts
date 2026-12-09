import { connectDB } from "@/lib/db";
import { createSession, hashPassword } from "@/lib/auth";
import { handleError } from "@/lib/http";
import { registerSchema } from "@/lib/validators";
import { User } from "@/models/User";

export async function POST(request: Request) {
  try {
    const { email, password } = registerSchema.parse(await request.json());
    await connectDB();
    const user = await User.create({ email, passwordHash: await hashPassword(password) });
    const token = await createSession(user.id);
    return Response.json({ user: { id: user.id, email: user.email }, token }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
