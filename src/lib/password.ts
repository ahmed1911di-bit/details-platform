import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const N = 2 ** 15, R = 8, P = 1, LEN = 32;
const derive = (pw: string, salt: Buffer, n: number, r: number, p: number) => new Promise<Buffer>((ok, no) =>
  scrypt(pw.normalize("NFKC"), salt, LEN, { N: n, r, p, maxmem: 256 * n * r }, (e, k) => (e ? no(e) : ok(k))));

/** تشفير باتجاه واحد (scrypt) مع ملح عشوائي لكل حساب. الأصل ما ينحفظ وما يقدر أحد يرجّعه */
export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return ["scrypt", N, R, P, salt.toString("base64url"), (await derive(pw, salt, N, R, P)).toString("base64url")].join("$");
}
const DUMMY = `scrypt$${N}$${R}$${P}$${Buffer.alloc(16).toString("base64url")}$${Buffer.alloc(LEN).toString("base64url")}`;
/** بدون حساب نحسب على قيمة وهمية، عشان وقت الرد ما يكشف وجود الحساب */
export async function checkPassword(pw: string, stored: string | undefined) {
  const [, n, r, p, salt, key] = (stored ?? DUMMY).split("$"), want = Buffer.from(key, "base64url");
  const got = await derive(pw, Buffer.from(salt, "base64url"), +n, +r, +p);
  return timingSafeEqual(got, want) && !!stored;
}

const COMMON = new Set("password password1 passw0rd qwertyui qwerty123 qwerty12 abcd1234 abc12345 a1234567 iloveyou 1q2w3e4r 1qaz2wsx asdfghjk java1234 details1 details123 saudi123 riyadh123".split(" "));
/** يرجع سبب الرفض، أو null إذا كانت مناسبة */
export function weakPassword(pw: string, own: (string | null | undefined)[] = []) {
  const s = pw.toLowerCase();
  if (pw.length < 8) return "كلمة المرور لازم تكون 8 خانات أو أكثر";
  if (new Set(s).size < 4 || COMMON.has(s) || "01234567890123456789".includes(s) || "98765432109876543210".includes(s)) return "كلمة المرور سهلة التخمين. اختر كلمة أصعب.";
  if (own.some((o) => o && (s === o.toLowerCase() || s === o.toLowerCase().split("@")[0]))) return "لا تستخدم جوالك أو بريدك ككلمة مرور";
  return null;
}
