import type { AnswerValue } from "@/db/schema";
import { blanksIn, fillIn, linesOf, noComments, plainCode, same, solved, textOf, type BQ } from "./bank-q";
import type { ErrSpec, JCode, JErr, JPart, Marks } from "./bank-types";
import { env } from "./env";

/**
 * تصحيح الأكواد على Java حقيقي: نجهز الكود، ونرسله لخدمة الكومبايل، ونترجم ردها.
 * الخدمة منفصلة عن المنصة (JAVA_URL) وما توصل لأي بيانات. إذا ما ردت نرجع null، والطالب يقارن بنفسه.
 */
type RawErr = { l: number; c: string; m: string };
type Raw = { ok: boolean; e: RawErr[]; o: string | null; s: string | null };
type Job = { run: boolean; src: string };
export const javaOn = () => !!env.get("JAVA_URL");
const SEP = "\u0001";

export async function java(jobs: Job[], wait = 20_000): Promise<Raw[] | null> {
  if (!jobs.length) return [];
  const url = env.get("JAVA_URL"),
    end = Date.now() + wait;
  if (!url) return null;
  const body = jobs.map((j) => (j.run ? "r" : "c") + j.src).join(SEP);
  for (let n = 0; n < 3; n++) {
    const left = end - Date.now();
    if (left < 500) return null;
    try {
      const r = await fetch(url, { method: "POST", body, signal: AbortSignal.timeout(left) });
      if (r.status === 503) {
        await new Promise((z) => setTimeout(z, 900 + Math.random() * 1200));
        continue;
      }
      if (!r.ok) return null;
      const o = (await r.json()) as Raw[];
      return o.length === jobs.length ? o : null;
    } catch {
      return null;
    }
  }
  return null;
}

/* ---------- تجهيز الكود ---------- */
/** نقسم الكود لكلاسات عشان ما يتكرر كلاس كتبه الطالب */
function tops(src: string) {
  const s = noComments(src),
    o: string[] = [];
  let d = 0,
    from = 0,
    q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === "\\") i++;
      else if (c === '"' || c === "\n") q = false;
      continue;
    }
    if (c === '"') q = true;
    else if (c === "{") d++;
    else if (c === "}" && !--d) {
      o.push(s.slice(from, i + 1));
      from = i + 1;
    }
  }
  return o;
}
const nameOf = (s: string) => /\b(?:class|interface|enum)\s+(\w+)/.exec(s)?.[1];
const IMP = /^[ \t]*import\s+[\w.*\s]+;/gm;
export function merge(mine: string, ctx: string[]) {
  const im = new Set<string>(),
    take = (s: string) =>
      s.replace(IMP, (m) => {
        im.add(m.trim());
        return "";
      }),
    a = take(mine),
    has = new Set([...noComments(a).matchAll(/\b(?:class|interface|enum)\s+(\w+)/g)].map((m) => m[1]));
  const c = ctx.flatMap((s) => tops(take(s))).filter((s) => !has.has(nameOf(s) ?? ""));
  return ([...im].join("") + a + "\n" + c.join("\n")).replace(
    /\bpublic\s+(?=(?:(?:abstract|final|static)\s+)*(?:class|interface|enum)\b)/g,
    "",
  );
}
const norm = (s: unknown) =>
  String(s ?? "")
    .split("\n")
    .map((l) => l.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .join("\n");
const wordy = (s: string) => /[\u0600-\u06ff]/.test(s) || !/[;{}()=<>@.]/.test(s);
const denied = (x: Raw) => (x.s ?? "").startsWith("deny");

/* ---------- رسائل Java بالعربي ---------- */
const EM: [RegExp, (m: string) => string][] = [
  [
    /cant\.resolve/,
    (m) => {
      const n = /symbol:\s+(?:variable|class|method|constructor)\s+([\w<>]+)/.exec(m)?.[1];
      return n ? `ما فيه شيء اسمه \`${n}\` في الكود. راجع الاسم.` : "فيه اسم مو معرف في الكود. راجع كتابته.";
    },
  ],
  [
    /expected/,
    (m) => {
      const x = /^(.+?) expected/.exec(m)?.[1];
      return x && !/class|<identifier>/.test(x)
        ? `ناقص \`${x.replace(/'/g, "")}\``
        : "فيه شيء ناقص أو زايد في الكتابة هنا.";
    },
  ],
  [/premature\.eof/, () => "ناقص قوس إغلاق `}` في آخر الكود."],
  [/not\.stmt|illegal\.start|else\.without|orphaned/, () => "ترتيب الكتابة غلط هنا. راجع الأقواس والفواصل."],
  [/unclosed\.str/, () => 'ناقص علامة `"` في آخر النص.'],
  [/prob\.found\.req|incompatible/, () => "النوع ما يناسب: القيمة نوعها غير النوع المطلوب."],
  [/type\.found\.req/, () => "ما يصير نوع primitive هنا. استخدم `Integer` أو `Double`."],
  [/might.*not.*init|var\.not\.init/, () => "متغير `final` ما أخذ قيمة."],
  [/cant\.assign.*final|cant\.assign\.val/, () => "ما تقدر تغير قيمة متغير `final`."],
  [/cant\.inherit\.from\.final/, () => "الكلاس `final` وما ينورث منه."],
  [/does\.not\.override\.abstract/, () => "باقي ميثود `abstract` ما كتبتها في الكلاس."],
  [/abstract\.cant\.be\.inst/, () => "الكلاس `abstract`، وما ينسوى منه أوبجكت."],
  [/abstract\.meth\.cant\.have\.body/, () => "الميثود الـ `abstract` ما لها بودي."],
  [/missing\.meth\.body/, () => "الميثود ناقصها بودي، أو كلمة `abstract`."],
  [/intf\.meth\.cant|abstract\.cant\.be\.accessed/, () => "ما تقدر تستدعي ميثود `abstract` بـ `super`."],
  [/unreported\.exception/, () => "فيه checked exception. تحتاج `throws` بهيدر الميثود، أو `try` و `catch`."],
  [/except\.already\.caught/, () => "السوبر كلاس مسك الاكسبشن قبل. حط السب كلاس أول."],
  [/except\.never\.thrown/, () => "الاكسبشن هذا ما ينرمي داخل `try`، فما يصير له `catch`."],
  [/try\.without/, () => "`try` ناقصها `catch` أو `finally`."],
  [/(catch|finally)\.without/, () => "`catch` أو `finally` بدون `try` قبلها على طول."],
  [/non-static/, () => "تستخدم شيء عادي (instance) داخل `static`."],
  [/cant\.apply/, () => "الباراميترات ما تناسب: راجع عددها وأنواعها."],
  [/report\.access/, () => "العضو `private` وما توصل له من هنا."],
  [/does\.not\.override\.superclass/, () => "`@Override` على ميثود مو موجودة في السوبر كلاس."],
  [/override\.weaker/, () => "الميثود لازم تكون `public` مثل الأصل."],
  [/override\.meth/, () => "هيدر الميثود يختلف عن السوبر كلاس."],
  [/missing\.ret/, () => "الميثود ناقصها `return`."],
  [/ret\.type\.req/, () => "الميثود ناقصها نوع الإرجاع، أو اسم الكونستركتر غلط."],
  [/operator\.cant/, () => "العلامة هذي ما تشتغل على هالأنواع."],
  [/already\.defined|duplicate/, () => "الاسم مكرر."],
  [/call\.must|first\.stmt|call\.to\.super/, () => "`super()` و `this()` لازم تكون أول سطر."],
  [/intf\.expected|no\.intf\.expected/, () => "اختلط عليك `extends` و `implements`."],
];
const er = (e: RawErr | undefined): JErr | undefined =>
  e && {
    l: e.l,
    a: EM.find(([r]) => r.test(e.c ?? ""))?.[1](e.m ?? "") ?? "فيه خطأ في الكتابة هنا.",
    m: (e.m ?? "").split("\n")[0].slice(0, 160),
  };

/* ---------- صحّح الخطأ ---------- */
const flat = (x: string) => noComments(x).replace(/\s+/g, "");
/** الكود بعد تصحيح كل الأخطاء، إلا واحد */
export const patched = (code: string, errs: ErrSpec[], except = -1) =>
  code.split("\n").map((x, i) => {
    for (const [j, e] of errs.entries()) if (j !== except && String(i + 1) in e.p) return e.p[i + 1] ?? "";
    return x;
  });
async function gradeErr(q: BQ, a: AnswerValue): Promise<JPart[] | null> {
  const v = linesOf(a),
    L = q.code.split("\n"),
    jobs: Job[] = [];
  type Plan = { l: number; del?: boolean; i: number[]; w?: boolean; t?: string; must?: string };
  const plan = q.errs.map((e, k): JPart | Plan => {
    const l = v.lines.find((n) => e.l.includes(n));
    if (l === undefined) return null;
    const raw = v.fixes[l];
    if (raw == null || flat(plainCode(raw)) === flat(L[l - 1] ?? "")) return { v: false, n: 1 };
    const T = plainCode(raw),
      t = noComments(T).trim(),
      z = patched(q.code, q.errs, k),
      put = (x: string) => {
        const y = [...z];
        y[l - 1] = x;
        return jobs.push({ run: false, src: merge(y.join("\n"), []) }) - 1;
      };
    if (!t) return { l, del: e.D === l || e.p[l] === null, i: [put("")] };
    if (e.ok && new RegExp(e.ok).test(e.ok[0] === "^" ? `${l}:${t}` : t)) return { v: true };
    return {
      l,
      t,
      w: wordy(t),
      must: e.must,
      i: [
        put(T),
        ...(/[;{}]\s*$/.test(t) ? [] : [put(T + ";"), put(T + " {"), put(z[l - 1] + "\n" + T + ";")]),
        put(z[l - 1] + "\n" + T),
        put(T + "\n" + z[l - 1]),
      ],
    };
  });
  const r = await java(jobs);
  if (!r) return null;
  return plan.map((o): JPart => {
    if (!o || "v" in o) return o;
    const p = o.i.map((i) => r[i]),
      k = p.findIndex((x) => x.ok);
    if (o.del !== undefined) return { v: o.del && k === 0, ...(!(o.del || k === 0) && { e: er(p[0].e[0]) }) };
    if (o.w) return { v: null };
    if (k < 0) {
      const b =
        p.find(
          (x) => x.e[0] && !/expected|illegal|not\.stmt|premature|orphan|without|ret\.type/.test(x.e[0].c),
        ) ?? p[0];
      return { v: false, e: er(b.e[0]) };
    }
    return { v: !o.must || new RegExp(o.must).test(o.t!) ? true : null };
  });
}

/* ---------- أكمل الكود ---------- */
const srcFill = (q: BQ, f: (k: number) => string) =>
  merge(fillIn(q.code, f), [...(q.x.jt?.ctx ?? []), q.x.jt?.t ?? ""]);
async function gradeFill(q: BQ, a: AnswerValue): Promise<JPart[] | null> {
  const b = q.blanks,
    mine = blanksIn(a),
    A = b.map((m, j) => {
      const x = plainCode(mine[j]),
        t = noComments(x).trim(),
        y = m[0].trim();
      return !t
        ? x
        : /;$/.test(y) && !/[;{}]$/.test(t)
          ? t + ";"
          : !/;$/.test(y) && /;$/.test(t)
            ? t.replace(/;+$/, "")
            : x;
    }),
    r: JPart[] = b.map((x, j) =>
      same(A[j], x, q.cs) ? { v: true } : A[j].trim() ? { v: null } : { v: false },
    ),
    bad = r.flatMap((x, j) => (x!.v === null ? [j] : []));
  if (!bad.length) return r;
  const run = q.x.ro != null,
    jobs = bad.map((j) => ({ run, src: srcFill(q, (k) => (k === j ? A[j] : b[k][0])) }));
  jobs.push({ run, src: srcFill(q, (k) => (A[k].trim() ? A[k] : b[k][0])) });
  const o = await java(jobs);
  if (!o) return null;
  const good = (x: Raw) => x.ok && (!run || (!x.s && norm(x.o) === norm(q.x.ro))),
    all = o[o.length - 1];
  bad.forEach((j, n) => {
    const x = o[n],
      unsure = q.x.unc?.includes(j);
    if (/^(\w+)\s*=\s*\1\s*;?$/.test(noComments(A[j]).trim()))
      r[j] = { v: false, h: "كذا الباراميتر ينحفظ في نفسه، ومتغير الكلاس ما يتغير." };
    else if (run && (good(x) || good(all))) r[j] = unsure ? { v: null, c: 1 } : { v: true };
    else if (!x.ok) {
      const e = er(x.e[0]),
        m = /cant\.resolve/.test(x.e[0]?.c ?? "") && /symbol:\s+variable\s+(\w+)/.exec(x.e[0].m)?.[1];
      if (e && m && !new RegExp("\\b" + m + "\\b").test(A[j]))
        e.a = `الاسم ما يطابق: باقي الكود يستخدم \`${m}\`.`;
      r[j] = !run && all.ok ? { v: null } : { v: false, e };
    } else if (!run || denied(x)) r[j] = { v: null, c: 1 };
    else
      r[j] = {
        v: false,
        o:
          x.s === "time"
            ? "الكود يعلق وما يخلص."
            : (x.s ?? "").startsWith("ex:")
              ? `الكود يطلع اكسبشن: \`${x.s!.slice(3).replace(/^(\w+\.)+/, "")}\``
              : "الكود يشتغل، بس المخرج يختلف عن المطلوب.",
      };
  });
  // فراغات تعتمد على بعض (نفس الاسم الجديد في أكثر من فراغ): نجربها مع بعض
  const ids = (t: string) =>
      new Set(
        noComments(t)
          .replace(/"(?:[^"\\]|\\.)*"/g, "")
          .match(/[A-Za-z_]\w*/g) ?? [],
      ),
    left = bad.filter((j) => r[j]!.v !== true && !r[j]!.h);
  if (left.length < 2) return r;
  const own = new Map(left.map((j) => [j, [...ids(A[j])].filter((x) => !ids(b[j][0]).has(x))])),
    groups: number[][] = [],
    seen = new Set<number>();
  for (const j of left) {
    if (seen.has(j)) continue;
    const g = [j];
    seen.add(j);
    for (let i = 0; i < g.length; i++)
      for (const k of left)
        if (!seen.has(k) && own.get(g[i])!.some((x) => own.get(k)!.includes(x))) {
          seen.add(k);
          g.push(k);
        }
    if (g.length > 1) groups.push(g);
  }
  if (!groups.length) return r;
  const o2 = await java(
    groups.map((g) => ({ run, src: srcFill(q, (k) => (g.includes(k) ? A[k] : b[k][0])) })),
  );
  if (!o2) return r;
  const toks = (t: string) => noComments(t).match(/"(?:[^"\\]|\\.)*"|[A-Za-z_]\w*|\d[\d.]*|\S/g) ?? [],
    renamed = (g: number[]) => {
      const m: Record<string, string> = {};
      return g.every((k) => {
        const x = toks(A[k]),
          y = toks(b[k][0]);
        return (
          x.length === y.length &&
          x.every((t, i) =>
            !/^[A-Za-z_]/.test(t) || !/^[A-Za-z_]/.test(y[i]) ? t === y[i] : (m[t] ??= y[i]) === y[i],
          )
        );
      });
    };
  groups.forEach((g, n) => {
    const x = o2[n],
      y = renamed(g);
    if (run ? good(x) : x.ok && y)
      g.forEach((k) => (r[k] = !y && q.x.unc?.includes(k) ? { v: null, c: 1 } : { v: true }));
    else if (!run && x.ok) g.forEach((k) => (r[k] = { v: null, c: 1 }));
  });
  return r;
}

/* ---------- اكتب الكود ---------- */
const hasMain = (s: string) => /\bvoid\s+main\s*\(/.test(noComments(s));
/** كود الطالب، أو الحل النموذجي، جاهز للتشغيل مع كلاس التجربة */
const program = (q: BQ, src: string) => merge(src, [q.x.test ?? "", q.x.show ? q.code : ""]);
async function gradeCode(q: BQ, a: AnswerValue): Promise<JCode | null> {
  let s = plainCode(textOf(a));
  const n0 = noComments(s),
    w = q.x.jt;
  if (!n0.trim()) return null;
  if (!w) {
    // سؤال من لوحة التحكم: نشغّل كود الطالب مع كلاس التجربة، ونقارن المخرج بمخرج الحل النموذجي
    const run = q.x.ro != null,
      o = await java([{ run, src: program(q, s) }]);
    if (!o) return null;
    const c = o[0];
    if (!c.ok) return { ok: false, r: null, e: c.e.slice(0, 3).map((x) => er(x)!) };
    if (!run || denied(c)) return { ok: true, r: null };
    return {
      ok: true,
      r: null,
      same: !c.s && norm(c.o) === norm(q.x.ro),
      o: c.o ?? "",
      want: q.x.ro,
      ...(c.s && { e: [{ l: 0, a: stopped(c.s), m: "" }] }),
    };
  }
  const tp = (w.tp && new RegExp(w.tp).exec(n0)?.[1]) || "T",
    re = (w.r ?? []).map((x) => new RegExp(x.replaceAll("{T}", tp)).test(n0));
  let off = 0;
  if (w.into && !new RegExp("class\\s+" + w.into[0] + "\\b").test(n0)) {
    const [h, t] = q.code.split(w.into[1]);
    off = h.split("\n").length - 1;
    s = h + s + t;
  } else if (w.main && !/\bclass\s+\w+/.test(n0))
    s = hasMain(n0) ? `class M__{${s}\n}` : `class M__{public static void main(String[] args){${s}\n}}`;
  const jobs: Job[] = [{ run: !!w.main, src: merge(s, w.ctx) }];
  if (w.t)
    jobs.push({
      run: true,
      src: merge(s, [
        ...w.ctx,
        w.x ?? "",
        `class T__{static void ok(int i,boolean b){System.out.println("\\n#"+i+"="+b);}public static void main(String[] a__){${w.t}}}`,
      ]),
    });
  const o = await java(jobs);
  if (!o) return null;
  const [c, t] = o,
    R: JCode = { ok: c.ok, r: [...re] };
  if (!c.ok) {
    R.e = c.e.slice(0, 3).map((x) => {
      const y = er(x)!;
      y.l -= off;
      return y;
    });
    return R;
  }
  if (w.main) {
    R.o = c.o ?? "";
    if (!denied(c))
      for (const [i, x] of Object.entries(w.out ?? {}))
        R.r![+i] = re[+i] && !c.s && new RegExp(x).test(c.o ?? "");
  }
  if (t) {
    if (!t.ok) R.sig = er(t.e[0]);
    else if (!denied(t)) {
      const got = new Map([...(t.o ?? "").matchAll(/#(\d+)=(\w+)/g)].map((m) => [+m[1], m[2] === "true"]));
      for (const m of w.t!.matchAll(/ok\((\d+),/g)) R.r![+m[1]] = got.get(+m[1]) === true;
    }
  }
  return R;
}
const stopped = (s: string) =>
  s === "time"
    ? "الكود يعلق وما يخلص."
    : s.startsWith("ex:")
      ? `الكود يطلع اكسبشن: \`${s.slice(3).replace(/^(\w+\.)+/, "")}\``
      : "الكود وقف وما كمّل.";

/** يصحح إجابة وحدة على Java. null = ما قدرنا نوصل له */
export async function judge(q: BQ, a: AnswerValue): Promise<Pick<Marks, "parts" | "code" | "off">> {
  if (q.type === "code") {
    const code = await gradeCode(q, a);
    return code ? { code } : { off: 1 };
  }
  const parts = q.type === "error" ? await gradeErr(q, a) : await gradeFill(q, a);
  return parts ? { parts } : { off: 1 };
}

/* ---------- فحص السؤال قبل ما يحفظه المدرس ---------- */
export type Tried = { ok: boolean; note: string; ro?: string };
const say = (e: RawErr[]) => {
  const x = er(e[0]);
  return x ? `السطر ${x.l}: ${x.a}` : "فيه ايرور في الكود";
};
/** يشغّل السؤال مع جوابه الصحيح، ويقول للمدرس وش صار */
export async function tryQuestion(q: BQ): Promise<Tried | null> {
  if (q.type === "output" || ((q.type === "mcq" || q.type === "multi") && q.code)) {
    const r = await java([{ run: true, src: runnable(q.code) }]);
    if (!r) return null;
    if (!r[0].ok) return { ok: false, note: say(r[0].e) };
    if (r[0].s === "nomain") return { ok: true, note: "الكود ما فيه ايرور، وما فيه main عشان نشغله." };
    if (denied(r[0])) return { ok: true, note: "الكود ما فيه ايرور. ما شغلناه لأنه يستخدم شيء برا المسموح." };
    return { ok: !r[0].s, note: r[0].s ? stopped(r[0].s) : "اشتغل الكود", ro: (r[0].o ?? "").trimEnd() };
  }
  if (q.type === "complete" || q.type === "code") {
    const src =
        q.type === "complete"
          ? srcFill(q, (k) => q.blanks[k]?.[0] ?? "")
          : q.x.jt
            ? merge(q.model, q.x.jt.ctx)
            : program(q, q.model),
      r = await java([{ run: true, src }]);
    if (!r) return null;
    const c = r[0];
    if (!c.ok)
      return {
        ok: false,
        note: `${q.type === "code" ? "الحل النموذجي" : "الكود مع إجاباتك"} فيه ايرور. ${say(c.e)}`,
      };
    if (c.s === "nomain" || denied(c))
      return {
        ok: true,
        note:
          c.s === "nomain"
            ? "ما فيه ايرور. ما فيه main، فبنتأكد من الايرور بس."
            : "ما فيه ايرور. ما شغلناه لأنه يستخدم شيء برا المسموح.",
      };
    return c.s
      ? { ok: false, note: stopped(c.s) }
      : { ok: true, note: "اشتغل على Java، ونقارن مخرج الطالب بهذا المخرج.", ro: (c.o ?? "").trimEnd() };
  }
  if (q.type === "error") {
    const r = await java([
      { run: false, src: merge(q.code, []) },
      { run: false, src: merge(patched(q.code, q.errs).join("\n"), []) },
      ...(q.errs.length > 1
        ? q.errs.map((_, k) => ({ run: false, src: merge(patched(q.code, q.errs, k).join("\n"), []) }))
        : []),
    ]);
    if (!r) return null;
    if (!r[1].ok) return { ok: false, note: `بعد تصحيحاتك باقي فيه ايرور. ${say(r[1].e)}` };
    if (r[0].ok)
      return { ok: false, note: "الكود الأصلي ما فيه ايرور عند Java، فالخطأ منطقي وبيصححه بالنص." };
    const idle = r.slice(2).findIndex((x) => x.ok);
    return idle >= 0
      ? { ok: false, note: `الخطأ رقم ${idle + 1} ما يطلع له ايرور عند Java، فتصحيحه بيكون بالنص.` }
      : { ok: true, note: "الكود فيه ايرور، وتصحيحاتك تخليه يشتغل." };
  }
  return { ok: true, note: "" };
}
/** كود بدون كلاس: نحطه داخل main */
const runnable = (code: string) =>
  /\b(class|interface|enum)\s+\w+/.test(noComments(code))
    ? merge(code, [])
    : `class M__{${hasMain(code) ? code : `public static void main(String[] args){${code}\n}`}\n}`;
export { solved };
