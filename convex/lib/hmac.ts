// PRD section 10. HMAC-SHA256 over "<timestamp>.<rawBody>", hex. Web Crypto only.
const enc = new TextEncoder();
export const WINDOW_SECONDS = 300;

async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sign(secret: string, body: string, now = Date.now()) {
  const timestamp = String(Math.floor(now / 1000));
  const signature = `sha256=${await hmacHex(secret, `${timestamp}.${body}`)}`;
  return { "X-LendLoop-Timestamp": timestamp, "X-LendLoop-Signature": signature };
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** True only for a matching signature with a timestamp within 300 s of now. */
export async function verify(secret: string, body: string, timestamp: string | null, signature: string | null, now = Date.now()) {
  if (!secret || !timestamp || !signature || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > WINDOW_SECONDS) return false;
  return safeEqual(signature, `sha256=${await hmacHex(secret, `${timestamp}.${body}`)}`);
}
