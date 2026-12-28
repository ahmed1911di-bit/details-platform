/**
 * يفصل الكود والإنجليزي عن العربي في نفس الجملة، عشان «"apple".compareTo("banana") سالبة» ما تتلخبط.
 * يرجع أجزاء بالترتيب، والفردي منها إنجليزي ينكتب من اليسار.
 */
const LATIN = /[^\u0600-\u06ff،؛؟«»\n]+/g;
const pair: Record<string, string> = { ")": "(", "]": "[", "}": "{", ">": "<" };
const n = (s: string, c: string) => s.split(c).length - 1;
/** يقص من الطرفين اللي ما يخص الكود: المسافات، ونقطة آخر الجملة، وقوس أو علامة تابعة للعربي */
function trim(s: string): [number, number] {
  let a = 0,
    b = s.length;
  for (let go = true; go && a < b;) {
    go = false;
    const x = s.slice(a, b),
      f = x[0],
      l = x[x.length - 1],
      close = pair[f] !== undefined, // يبدأ بقوس إغلاق
      openL = Object.values(pair).includes(l);
    if (/[\s:.,!?…/|+*=–-]/.test(f) || close) a++;
    else if (/[\s:,!?…–-]/.test(l) || openL) b--;
    else if (l === "." && !/\d\.$/.test(x)) b--;
    else if (f === '"' && n(x, '"') % 2) a++;
    else if (l === '"' && n(x, '"') % 2) b--;
    else if (
      Object.values(pair).includes(f) &&
      n(x, f) >
        n(
          x,
          Object.keys(pair).find((k) => pair[k] === f)!,
        )
    )
      a++;
    // «->» و «>=» ليست أقواسًا
    else if (pair[l] && !/[-=]>$/.test(x) && n(x, l) > n(x, pair[l])) b--;
    else continue;
    go = true;
  }
  return [a, b];
}
export function runs(s: string): string[] {
  const out: string[] = [];
  let at = 0;
  for (const m of s.matchAll(LATIN)) {
    const [a, b] = trim(m[0]);
    if (b <= a || !/[A-Za-z]/.test(m[0].slice(a, b))) continue;
    out.push(s.slice(at, m.index + a), m[0].slice(a, b));
    at = m.index + b;
  }
  out.push(s.slice(at));
  return out;
}
