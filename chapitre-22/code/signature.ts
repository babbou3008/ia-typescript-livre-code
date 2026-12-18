import { createHmac, timingSafeEqual } from "node:crypto";

// Header format used in this chapter: "t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">".
// The event id lives INSIDE the body, so the signature covers it: nobody can change it without breaking the signature.
// It is OUR format, inspired by common practice. A real sender (a payment provider, a code host...)
// has its own header, algorithm and rules: read its documentation and follow it exactly.
// `body` is a string (the sender side, in our examples) or the Buffer received: the HMAC is computed on BYTES.
export const signBody = (secret: string, timestamp: number, body: string | Buffer): string =>
  createHmac("sha256", secret).update(`${timestamp}.`).update(body).digest("hex");

export const signatureHeader = (secret: string, timestamp: number, body: string | Buffer): string =>
  `t=${timestamp},v1=${signBody(secret, timestamp, body)}`;

export type SignatureCheck = { ok: true } | { ok: false; reason: "missing" | "malformed" | "too-old" | "mismatch" };

// `body` must be the RAW bytes received: re-serializing the JSON, or decoding the bytes to text and encoding them again,
// would change them (invalid UTF-8 sequences are replaced when decoding).
export function verifySignature(secret: string, header: string | undefined, body: string | Buffer, nowSeconds: number, toleranceSeconds = 300): SignatureCheck {
  if (!header) return { ok: false, reason: "missing" };
  const fields = Object.fromEntries(header.split(",").map((part) => part.trim().split("=") as [string, string]));
  const timestamp = Number(fields.t);
  if (!Number.isInteger(timestamp) || !/^[0-9a-f]{64}$/.test(fields.v1 ?? "")) return { ok: false, reason: "malformed" };
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) return { ok: false, reason: "too-old" };
  const expected = Buffer.from(signBody(secret, timestamp, body), "hex");
  const received = Buffer.from(fields.v1, "hex");
  // Constant-time comparison: the time taken does not reveal how many characters were right.
  return timingSafeEqual(expected, received) ? { ok: true } : { ok: false, reason: "mismatch" };
}
