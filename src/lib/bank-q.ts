import type { AnswerValue } from "@/db/schema";
import type { ErrSpec, Marks, QExtra } from "./bank-types";
import { normCode, normOutput } from "./grade";
import { BLANK, kindOf, type QKind, type QType } from "./labels";

/** السؤال كما يحتاجه التصحيح والعرض، من أي صف في جدول الأسئلة */
export type BQ = {
  id: string;
  type: QType;
  kind: QKind;
  prompt: string;
  code: string;
  options: string[];
  right: number[];
  /** المخرجات المقبولة */
  outs: string[];
  errs: ErrSpec[];
  blanks: string[][];
  model: string;
  ex: string;
  cs: boolean;
  x: QExtra;
};
type Row = {
  id: string;
  type: QType;
  look: "" | "tf" | "scn";
  prompt: string;
  code: string;
  options: string[];
  correctIndex: number;
  errorLine: number;
  accepted: string[];
  caseSensitive: boolean;
  explanation: string;
  x: QExtra;
};
export const toBQ = (q: Row): BQ => ({
  id: q.id,
  type: q.type,
  kind: kindOf(q),
  prompt: q.prompt,
  code: q.code,
  options: q.options,
  right: q.type === "mcq" ? [q.correctIndex] : q.type === "multi" ? (q.x.right ?? []) : [],
  outs: q.type === "output" ? q.accepted : [],
  errs:
    q.type !== "error"
      ? []
      : (q.x.errs ?? [
          { l: [q.errorLine], f: q.accepted[0] ?? "", p: { [q.errorLine]: q.accepted[0] ?? "" } },
        ]),
  blanks: q.type === "complete" ? q.accepted.map((a) => a.split("\n")) : [],
  model: q.type === "code" || q.type === "essay" ? (q.accepted[0] ?? "") : "",
  ex: q.explanation,
  cs: q.caseSensitive,
  x: q.x,
});

/** نسخة السؤال اللي تروح للمتصفح: بدون الجواب ولا الشرح */
export const pubQ = (
  q: Row & { points: number; answerMode: "text" | "file" | "both"; fileMediaId: string | null },
  itemId: string | null = null,
) => ({
  id: q.id,
  type: q.type,
  kind: kindOf(q),
  prompt: q.prompt,
  code: q.code,
  options: q.options,
  caseSensitive: q.caseSensitive,
  points: q.points,
  answerMode: q.answerMode,
  file: q.fileMediaId && itemId ? { itemId, mediaId: q.fileMediaId } : null,
  img: q.x.img && { q: q.x.img.q, o: q.x.img.o },
  fig: q.x.fig,
  exp: q.x.exp,
  nErr: q.x.errs?.length,
  show: q.x.show,
  /** عرض كل فراغ بالتقريب، عشان ما يضيق على الجواب الطويل */
  wide:
    q.type === "complete"
      ? q.accepted.map((a) => {
          const n = a.split("\n")[0].length;
          return n <= 7 ? 9 : n <= 15 ? 17 : n <= 27 ? 28 : 38;
        })
      : undefined,
  /** يتصحح على Java بدون انتظار المدرس */
  auto: q.type === "code" && (!!q.x.jt || q.x.ro != null),
});

/** حروف الجوال الذكية ترجع لحروف الكود العادية */
export const plainCode = (s: unknown) =>
  String(s ?? "")
    .replace(/[“”„«»]/g, '"')
    .replace(/[‘’`]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/\u00a0/g, " ")
    // eslint-disable-next-line no-control-regex
    .replace(/\r|\u0001/g, "");
export const noComments = (s: string) =>
  s.replace(/("(?:[^"\\\n]|\\.)*")|\/\/.*$|\/\*[\s\S]*?\*\//gm, (_m, a?: string) => a ?? "");
/** يوحّد طرق الكتابة اللي ما تفرق في المعنى */
const canon = (s: string, cs: boolean) => {
  const t = plainCode(s)
    .replace(/\/\/.*$/gm, "")
    .replace(/\bthis\.(?=\w+\()/g, "")
    .replace(/^\s*(private|public|protected)\s+(?=J[A-Z])/, "")
    .replace(/"(Center|South|North|East|West)"/g, (_, x: string) => "BorderLayout." + x.toUpperCase())
    .replace(/setText\(\s*String\.valueOf\((.+)\)\s*\)/, 'setText(""+$1)')
    .replace(/setText\(\s*(?!"")([^"]+?)\s*\+\s*""\s*\)/, 'setText(""+$1)')
    .replace(/new\s+JLabel\(\s*"\s*([^"]*?)\s*"/g, 'new JLabel("$1"');
  const n = normCode(t, cs)
    .replace(/[;{]+$/, "")
    .replace(/^}+/, "");
  return n
    .replace(/^add\((\w+)\)$/, "add($1,BorderLayout.CENTER)")
    .replace(/^add\((\w+),BorderLayout\.CENTER\)$/i, "add($1,BorderLayout.CENTER)");
};
export const same = (a: unknown, l: string[], cs = true) => {
  const c = canon(String(a ?? ""), cs);
  return !!c && l.some((x) => canon(x, cs) === c);
};
const flat = (s: string) => noComments(plainCode(s)).replace(/\s+/g, "");
const lines = (s: string, cs: boolean) => normOutput(plainCode(s), cs).split("\n").filter(Boolean);

/* ---------- قراءة إجابة الطالب ---------- */
export const picksOf = (a: AnswerValue | undefined): number[] =>
  typeof a === "number" ? [a] : typeof a === "object" && a && "picks" in a ? a.picks : [];
export const blanksIn = (a: AnswerValue | undefined): string[] =>
  typeof a === "object" && a && "blanks" in a ? a.blanks : [];
export const linesOf = (a: AnswerValue | undefined): { lines: number[]; fixes: Record<string, string> } =>
  typeof a === "object" && a && "lines" in a
    ? a
    : typeof a === "object" && a && "line" in a
      ? { lines: a.line ? [a.line] : [], fixes: a.line ? { [a.line]: a.fix } : {} }
      : { lines: [], fixes: {} };
export const textOf = (a: AnswerValue | undefined): string =>
  typeof a === "string"
    ? a
    : typeof a === "object" && a && "src" in a
      ? [a.src, ...a.files.map((f) => f.code)].filter((x) => x.trim()).join("\n")
      : "";
export const emptyA = (t: QType, a: AnswerValue | undefined) =>
  a === null || a === undefined
    ? true
    : t === "mcq" || t === "multi"
      ? !picksOf(a).length
      : t === "error"
        ? !linesOf(a).lines.length
        : t === "complete"
          ? !blanksIn(a).some((x) => x?.trim())
          : !textOf(a).trim();

/* ---------- التصحيح ---------- */
export type ErrMark = { l: number; f: string; n: boolean; ok: boolean | null; same: boolean; self: boolean };
export type Graded = {
  s: number;
  p: number;
  /** المخرج: كل سطر صح أو لا */
  rows?: boolean[];
  /** الكلام صح وأماكن الأسطر تختلف */
  nl?: boolean;
  errs?: ErrMark[];
  blanks?: boolean[];
  rub?: number[];
};
/** يصحح من النص، ومن رد Java إذا انحفظ، ومن تعديل الطالب لنفسه */
export function grade(q: BQ, a: AnswerValue | undefined, m: Partial<Marks> = {}): Graded {
  const me = m.me ?? {};
  if (q.type === "mcq" || q.type === "multi") {
    const x = [...picksOf(a)].sort().join(),
      y = [...q.right].sort().join();
    return { s: x && x === y ? 1 : 0, p: 0 };
  }
  if (q.type === "output") {
    const x = lines(textOf(a), q.cs);
    if (!x.length) return { s: 0, p: 0 };
    let best: Graded = { s: -1, p: 0 };
    for (const o of q.outs) {
      const y = lines(o, q.cs);
      let g: Graded;
      if (x.join(" ") === y.join(" ")) g = { s: 1, p: 0, nl: x.length !== y.length };
      else {
        const rows = y.map((l, i) => x[i] === l);
        g = { s: rows.filter(Boolean).length / Math.max(x.length, y.length), p: 0, rows };
      }
      if (g.s > best.s) best = g;
    }
    return best.s < 0 ? { s: 0, p: 0 } : best;
  }
  if (q.type === "error") {
    const v = linesOf(a),
      L = q.code.split("\n");
    let s = 0,
      p = 0;
    const errs = q.errs.map((e, i): ErrMark => {
      const l = v.lines.find((n) => e.l.includes(n));
      if (l === undefined) return { l: 0, f: "", n: false, ok: false, same: false, self: false };
      const f = v.fixes[l] ?? L[l - 1] ?? "",
        n = flat(f) === flat(L[l - 1] ?? ""),
        fix = e.p[l];
      const text =
        !n &&
        (same(f, [e.f], q.cs) ||
          e.f.split(/\s{3,}| {2}\(/).some((z) => z.length > 5 && same(f, [z], q.cs)) ||
          (typeof fix === "string" && !fix.includes("\n") && same(f, [fix], q.cs)) ||
          (!f.trim() && (e.D === l || fix === null)));
      const j = m.parts?.[i],
        ok = me[i] ?? (text || (n || !f.trim() ? false : (j?.v ?? null)));
      if (ok === null) p++;
      s += 1 / 3 + (ok ? 2 / 3 : 0);
      return { l, f, n, ok, same: text, self: !text && !n && (j?.v ?? null) === null };
    });
    return { s: q.errs.length ? s / q.errs.length : 0, p, errs };
  }
  if (q.type === "complete") {
    const v = blanksIn(a),
      blanks = q.blanks.map((b, i) => same(v[i], b, q.cs) || m.parts?.[i]?.v === true || !!me[i]);
    return { s: blanks.length ? blanks.filter(Boolean).length / blanks.length : 0, p: 0, blanks };
  }
  // كود أو مقالي
  const has = !!textOf(a).trim(),
    n = q.x.rub?.length ?? 0,
    j = m.code;
  if (!has) return { s: 0, p: 0, rub: [] };
  if (n) {
    const r = m.rub ?? (j?.r ? j.r.flatMap((x, i) => (x ? [i] : [])) : null);
    return {
      s: r ? (r.length / n) * (m.rub ? 1 : j?.ok === false ? 0.75 : j?.sig ? 0.9 : 1) : 0,
      p: r ? 0 : 1,
      rub: r ?? [],
    };
  }
  // بدون نقاط: نتيجة التشغيل، أو يقارن الطالب بنفسه (0 غلط، 1 نصها، 2 صح)
  if (m.rub) return { s: (m.rub[0] ?? 0) / 2, p: 0, rub: m.rub };
  if (j?.ok === false) return { s: 0, p: 0, rub: [0] };
  if (j?.same !== undefined) return { s: j.same ? 1 : 0.5, p: 0, rub: [j.same ? 2 : 1] };
  return { s: 0, p: 1, rub: [] };
}
export const full = (s: number) => s >= 0.999;

/** الكود كامل بالجواب الصحيح */
export const fillIn = (code: string, f: (k: number) => string) => {
  let k = 0;
  return code
    .split(BLANK)
    .map((t, i) => (i ? f(k++) + t : t))
    .join("");
};
export const solved = (q: BQ) =>
  q.type === "complete" ? fillIn(q.code, (k) => q.blanks[k]?.[0] ?? "") : q.model || q.code;

/** هل يحتاج السؤال تشغيل على Java؟ أول نقارن بالنص، واللي يختلف نجربه */
export function needsJava(q: BQ, a: AnswerValue | undefined, g: Graded) {
  if (emptyA(q.type, a)) return false;
  if (q.type === "code") return true;
  if (q.type === "error") return g.errs!.some((x) => x.self);
  if (q.type === "complete") return g.blanks!.some((x, j) => !x && !!blanksIn(a)[j]?.trim());
  return false;
}

/** اللي ينكشف للطالب بعد «شوف الجواب» */
export const reveal = (q: BQ, a: AnswerValue | undefined, m: Partial<Marks> = {}) => ({
  g: grade(q, a, m),
  empty: emptyA(q.type, a),
  right: q.right,
  out: q.outs[0] ?? "",
  errs: q.errs.map((e) => ({ l: e.l, f: e.f, ex: e.ex ?? "" })),
  blanks: q.blanks.map((b) => b[0]),
  bw: q.x.bw ?? [],
  model: q.model,
  rubs: q.x.rub ?? [],
  ex: q.ex,
  exImg: q.x.img?.ex,
  m: { parts: m.parts, code: m.code, off: m.off, me: m.me, rub: m.rub },
});
export type Reveal = ReturnType<typeof reveal>;
