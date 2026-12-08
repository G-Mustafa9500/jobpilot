// AES-GCM encrypt/decrypt for Gmail OAuth tokens.
// Uses GMAIL_ENCRYPTION_KEY when set (preferred); falls back to JWT_SECRET for
// backwards compatibility with tokens encrypted before the dedicated key was added.
const enc = new TextEncoder();
const dec = new TextDecoder();

function keyMaterial(): string {
  const k = process.env.GMAIL_ENCRYPTION_KEY ?? process.env.JWT_SECRET ?? "dev-secret";
  return k.slice(0, 32).padEnd(32, "0");
}

async function getKey(): Promise<CryptoKey> {
  const raw = enc.encode(keyMaterial());
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encrypt(plain: string): Promise<string> {
  const key = await getKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plain));
  const combined = new Uint8Array(12 + cipherBuf.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(cipherBuf), 12);
  return Buffer.from(combined).toString("base64");
}

export async function decrypt(b64: string): Promise<string> {
  const key = await getKey();
  const combined = Buffer.from(b64, "base64");
  const iv = combined.subarray(0, 12);
  const cipher = combined.subarray(12);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
  return dec.decode(plainBuf);
}
