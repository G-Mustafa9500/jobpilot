import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { connectDB } from "@/lib/db";
import { GmailToken } from "@/models/GmailToken";
import { encrypt } from "@/lib/gmailCrypto";
import { getSessionUserId } from "@/lib/auth";
import { verifyGmailState } from "@/lib/gmailState";

export async function GET(req: NextRequest) {
  await connection();
  // Validate CSRF state
  const cookieState = req.cookies.get("jp_oauth_state")?.value;
  const paramState  = req.nextUrl.searchParams.get("state");
  const errorUrl    = new URL("/gmail/error", req.url);

  const clearStateCookie = (r: NextResponse) => {
    r.cookies.set("jp_oauth_state", "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/auth/gmail/callback",
      maxAge: 0,
    });
    return r;
  };

  // Desktop flow: the state is a signed, short-lived token that names the user (the browser has no
  // JobPilot session). Browser flow: the state must match the cookie AND a session must exist.
  let userId = await verifyGmailState(paramState);
  if (!userId) {
    if (!cookieState || !paramState || cookieState !== paramState) {
      return clearStateCookie(NextResponse.redirect(errorUrl));
    }
    userId = await getSessionUserId();
    if (!userId) return clearStateCookie(NextResponse.redirect(errorUrl));
  }

  const code = req.nextUrl.searchParams.get("code");
  if (!code) return clearStateCookie(NextResponse.redirect(errorUrl));

  const clientId     = process.env.GOOGLE_CLIENT_ID!;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET!;
  const redirectUri  = process.env.GOOGLE_REDIRECT_URI!;

  // Exchange code for tokens
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }),
  });
  const tokens = await tokenRes.json();
  if (!tokenRes.ok) return clearStateCookie(NextResponse.redirect(errorUrl));

  // Fetch Gmail address
  const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  const profile = await profileRes.json();

  await connectDB();
  await GmailToken.findOneAndUpdate(
    { userId },
    {
      userId,
      accessToken:  await encrypt(tokens.access_token),
      refreshToken: await encrypt(tokens.refresh_token || ""),
      expiresAt:    new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000),
      email:        profile.email ?? "",
    },
    { upsert: true, new: true },
  );

  return clearStateCookie(NextResponse.redirect(new URL("/gmail/connected", req.url)));
}
