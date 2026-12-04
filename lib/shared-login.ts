export const sessionName = "__Host-gemini_session";
export const sessionSeconds = 7 * 24 * 60 * 60;
export const cookieOptions = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;
export const privateHeaders = { "Cache-Control": "private, no-store, max-age=0", "Vercel-CDN-Cache-Control": "no-store" };

const encoder = new TextEncoder();

export function loginSecret(): string | undefined {
  const value = process.env.CHAT_LOGIN_SECRET;
  return value && value.length >= 32 ? value : undefined;
}

async function signingKey(secret: string) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function validCredentials(username: unknown, password: unknown, secret: string) {
  if (username !== "gemini" || typeof password !== "string" || password.length > 4096) return false;
  const challenge = encoder.encode("gemini-shared-login:credential:v1");
  const expected = await crypto.subtle.sign("HMAC", await signingKey(secret), challenge);
  if (!password) return false;
  return crypto.subtle.verify("HMAC", await signingKey(password), expected, challenge);
}

export async function createSession(secret: string) {
  const expires = Math.floor(Date.now() / 1000) + sessionSeconds;
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  const body = expires + "." + nonce;
  const signature = await crypto.subtle.sign("HMAC", await signingKey(secret), encoder.encode("gemini-session:v1:" + body));
  return body + "." + hex(new Uint8Array(signature));
}

export async function validSession(token: string | undefined) {
  const secret = loginSecret();
  if (!secret || !token || !/^\d{10}\.[0-9a-f]{32}\.[0-9a-f]{64}$/.test(token)) return false;
  const [expires, nonce, signature] = token.split(".");
  const now = Math.floor(Date.now() / 1000);
  if (Number(expires) <= now || Number(expires) > now + sessionSeconds) return false;
  const bytes = Uint8Array.from(signature.match(/../g)!, (pair) => parseInt(pair, 16));
  return crypto.subtle.verify("HMAC", await signingKey(secret), bytes, encoder.encode("gemini-session:v1:" + expires + "." + nonce));
}
