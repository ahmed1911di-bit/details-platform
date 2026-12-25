import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { passwordRules } from "./password-rules";

const N = 2 ** 15,
  R = 8,
  P = 1,
  LEN = 32;
const derive = (pw: string, salt: Buffer, n: number, r: number, p: number) =>
  new Promise<Buffer>((ok, no) =>
    scrypt(pw.normalize("NFKC"), salt, LEN, { N: n, r, p, maxmem: 256 * n * r }, (e, k) =>
      e ? no(e) : ok(k),
    ),
  );

/** تشفير باتجاه واحد (scrypt) مع ملح عشوائي لكل حساب. الأصل ما ينحفظ وما يقدر أحد يرجّعه */
export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return [
    "scrypt",
    N,
    R,
    P,
    salt.toString("base64url"),
    (await derive(pw, salt, N, R, P)).toString("base64url"),
  ].join("$");
}
const DUMMY = `scrypt$${N}$${R}$${P}$${Buffer.alloc(16).toString("base64url")}$${Buffer.alloc(LEN).toString("base64url")}`;
/** بدون حساب نحسب على قيمة وهمية، عشان وقت الرد ما يكشف وجود الحساب */
export async function checkPassword(pw: string, stored: string | undefined) {
  const [, n, r, p, salt, key] = (stored ?? DUMMY).split("$"),
    want = Buffer.from(key, "base64url");
  const got = await derive(pw, Buffer.from(salt, "base64url"), +n, +r, +p);
  return timingSafeEqual(got, want) && !!stored;
}

/** يرجع سبب الرفض، أو null إذا تحققت كل الشروط */
export function weakPassword(pw: string) {
  const no = passwordRules(pw).filter((r) => !r.ok);
  return no.length ? `كلمة المرور ناقصها شرط: ${no[0].label}` : null;
}
