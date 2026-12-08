import { GmailToken } from "@/models/GmailToken";
import { decrypt, encrypt } from "./gmailCrypto";

// Keywords → Kanban status
const INTERVIEW_KW = /interview|schedule|call|meet|zoom|teams|google meet/i;
const OFFER_KW     = /offer|congratulations|pleased to offer|welcome aboard/i;
const REJECTED_KW  = /unfortunately|not moving forward|other candidates|regret/i;

export type EmailMatch = {
  subject: string;
  from: string;
  date: string;
  snippet: string;
  detectedStatus: "interview" | "offer" | "rejected" | null;
};

async function freshAccessToken(userId: string): Promise<string | null> {
  const doc = await GmailToken.findOne({ userId });
  if (!doc) return null;

  if (doc.expiresAt > new Date(Date.now() + 60_000)) {
    return decrypt(doc.accessToken);
  }

  // Refresh
  const refresh = await decrypt(doc.refreshToken);
  if (!refresh) return null;

  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id:     process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      refresh_token: refresh,
      grant_type:    "refresh_token",
    }),
  });
  if (!r.ok) return null;
  const data = await r.json();

  await GmailToken.updateOne({ userId }, {
    accessToken: await encrypt(data.access_token),
    expiresAt:   new Date(Date.now() + (data.expires_in ?? 3600) * 1000),
  });

  return data.access_token as string;
}

export async function fetchEmailsForCompany(
  userId: string,
  company: string,
): Promise<EmailMatch[]> {
  const token = await freshAccessToken(userId);
  if (!token) return [];

  // Strip quotes so the company name can't break out of the Gmail search string
  const safeCompany = company.replace(/"/g, "");
  const q = encodeURIComponent(`"${safeCompany}" in:inbox`);
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${q}&maxResults=10`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!listRes.ok) return [];
  const list = await listRes.json();
  if (!list.messages?.length) return [];

  const emails: EmailMatch[] = [];

  for (const { id } of list.messages.slice(0, 5)) {
    const msgRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!msgRes.ok) continue;
    const msg = await msgRes.json();

    const headers: { name: string; value: string }[] = msg.payload?.headers ?? [];
    const get = (name: string) => headers.find((h) => h.name === name)?.value ?? "";

    const subject = get("Subject");
    const from    = get("From");
    const date    = get("Date");
    const snippet: string = msg.snippet ?? "";

    const detectedStatus =
      OFFER_KW.test(subject + " " + snippet)     ? "offer"     :
      INTERVIEW_KW.test(subject + " " + snippet) ? "interview" :
      REJECTED_KW.test(subject + " " + snippet)  ? "rejected"  :
      null;

    emails.push({ subject, from, date, snippet, detectedStatus });
  }

  return emails;
}
