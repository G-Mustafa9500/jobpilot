import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
import { createSession, verifyPassword } from "@/lib/auth";
import { handleError, jsonError } from "@/lib/http";
import { loginSchema } from "@/lib/validators";
import { User } from "@/models/User";

// Hash of a random string: compared when the email is unknown so response time
// does not reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync("jobpilot-dummy-password", 12);

export async function POST(request: Request) {
  try {
    const { email, password } = loginSchema.parse(await request.json());
    await connectDB();
    const user = await User.findOne({ email }).select("+passwordHash");
    const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) return jsonError(401, "Invalid email or password");
    const token = await createSession(user.id);
    return Response.json({ user: { id: user.id, email: user.email }, token });
  } catch (err) {
    return handleError(err);
  }
}
