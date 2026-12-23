/** شروط كلمة المرور. نفس الملف يشتغل في الصفحة (العلامات) وفي السيرفر (القرار)، فما يختلفون */
const COMMON = new Set("password1 password12 password123 passw0rd qwerty12 qwerty123 abcd1234 abc12345 abc123456 a1234567 a12345678 aa123456 1234abcd 1q2w3e4r 1qaz2wsx java1234 details1 details123 saudi123 riyadh123 admin123 welcome1 iloveyou1".split(" "));
export type Rule = { label: string; ok: boolean };
export function passwordRules(pw: string, own: (string | null | undefined)[] = []): Rule[] {
  const s = pw.normalize("NFKC").trim().toLowerCase(), long = pw.length >= 8;
  const mine = own.some((o) => { const v = o?.trim().toLowerCase(); return !!v && (s === v || s === v.split("@")[0]); });
  return [
    { label: "8 خانات أو أكثر", ok: long },
    { label: "فيها حرف واحد على الأقل", ok: /\p{L}/u.test(pw) },
    { label: "فيها رقم واحد على الأقل", ok: /\p{Nd}/u.test(pw) },
    { label: "مو كلمة منتشرة مثل abcd1234، ولا نفس بريدك", ok: long && !mine && !COMMON.has(s) && new Set(s).size >= 4 },
  ];
}
