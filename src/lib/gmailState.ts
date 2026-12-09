import { SignJWT, jwtVerify } from "jose";
import { randomBytes } from "crypto";

// Signed OAuth `state` for the desktop flow. The browser that returns from Google has no
// JobPilot session cookie, so the state itself carries the (signed, short-lived) user id.
//
// It is signed with a key DERIVED from JWT_SECRET (not JWT_SECRET itself). Session cookies are
// verified with the raw secret, so a state token can never be replayed as a session, and a
// session token can never be accepted as a state.
const PURPOSE = "gmail-oauth";
const TTL_SECONDS = 10 * 60;

async function stateKey(): Promise<Uint8Array> {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error("JWT_SECRET must be set (min 32 chars)");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${s}|${PURPOSE}`));
  return new Uint8Array(digest);
}

export async function signGmailState(userId: string): Promise<string> {
  return new SignJWT({ purpose: PURPOSE, nonce: randomBytes(12).toString("hex") })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${TTL_SECONDS}s`)
    .sign(await stateKey());
}

/** Returns the user id the state was issued for, or null if it is missing, forged or expired. */
export async function verifyGmailState(token: string | null): Promise<string | null> {
  if (!token || token.length > 2000) return null;
  try {
    const { payload } = await jwtVerify(token, await stateKey(), { algorithms: ["HS256"] });
    return payload.purpose === PURPOSE && typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}
