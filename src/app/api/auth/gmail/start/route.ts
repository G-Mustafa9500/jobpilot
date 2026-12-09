import { requireUserId } from "@/lib/auth";
import { signGmailState } from "@/lib/gmailState";
import { handleError, jsonError } from "@/lib/http";

// Read-only access to the inbox, plus the account's email address.
const SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ");

/**
 * Starts the Gmail connection for the desktop app. Returns the Google consent URL; the desktop
 * opens it in the user's normal browser. The callback identifies the user from the signed state.
 */
export async function POST() {
  try {
    const userId = await requireUserId();
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const redirectUri = process.env.GOOGLE_REDIRECT_URI;
    if (!clientId || !redirectUri) return jsonError(503, "Gmail connection is not configured on the server.");

    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", SCOPES);
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");
    url.searchParams.set("state", await signGmailState(userId));
    return Response.json({ url: url.toString() });
  } catch (err) {
    return handleError(err);
  }
}
