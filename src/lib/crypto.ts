import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { env } from "./env";

export const token = (n = 32) => randomBytes(n).toString("base64url");
export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const hmac = (s: string, purpose: string) =>
  createHmac("sha256", env.secret()).update(`${purpose}\n${s}`).digest("base64url");
export const otpCode = () => String(randomInt(0, 10000)).padStart(4, "0");

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** تذكرة موقّعة قصيرة العمر: payload.exp.signature */
export function sign(payload: object, purpose: string, ttlSec: number) {
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec }),
  ).toString("base64url");
  return `${body}.${hmac(body, purpose)}`;
}
export function verify<T>(ticket: string, purpose: string): T | null {
  const [body, sig] = String(ticket).split(".");
  if (!body || !sig || !safeEqual(sig, hmac(body, purpose))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    return p.exp >= Date.now() / 1000 ? (p as T) : null;
  } catch {
    return null;
  }
}
