import type { AnswerValue } from "@/db/schema";
import type { QExtra } from "./bank-types";
import type { QType } from "./labels";

export type GradeQ = {
  type: QType;
  correctIndex: number;
  errorLine: number;
  accepted: string[];
  caseSensitive: boolean;
  x?: QExtra;
};

/** أسئلة يصححها المدرس بنفسه */
export const manual = (type: GradeQ["type"]) => type === "code" || type === "essay";
const lower = (s: string, cs: boolean) => (cs ? s : s.toLowerCase());

/** مخرج البرنامج: نتجاهل المسافات في أطراف الأسطر وتكرار المسافات والأسطر الفاضية في البداية والنهاية */
export const normOutput = (s: string, cs = true) =>
  lower(
    String(s ?? "")
      .replace(/\r/g, "")
      .split("\n")
      .map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim())
      .join("\n")
      .replace(/^\n+|\n+$/g, ""),
    cs,
  );

/** سطر كود: نتجاهل المسافات خارج النصوص والفاصلة المنقوطة الأخيرة، ونحافظ على ما داخل علامات التنصيص */
export function normCode(s: string, cs = true) {
  const src = String(s ?? "")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
  let out = "";
  for (const m of src.matchAll(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\s+|[A-Za-z0-9_$]+|[^\s]/g)) {
    const t = m[0];
    if (/^\s/.test(t)) {
      // المسافة بين كلمتين تفرق (int x ≠ intx)، وغيرها ما يفرق
      const next = src.slice(m.index! + t.length, m.index! + t.length + 1);
      if (/[A-Za-z0-9_$]$/.test(out) && /[A-Za-z0-9_$]/.test(next)) out += " ";
    } else out += t;
  }
  return lower(out.replace(/;+$/, ""), cs);
}

export const isBlank = (type: GradeQ["type"], a: AnswerValue | undefined) => {
  if (a === null || a === undefined) return true;
  if (type === "mcq") return typeof a !== "number";
  if (type === "multi") return typeof a !== "object" || !("picks" in a) || !a.picks.length;
  if (type === "output" || type === "essay") return !String(a).trim();
  if (type === "code") return typeof a !== "object" || !("src" in a) || (!a.src.trim() && !a.files.length);
  if (type === "complete")
    return typeof a !== "object" || !("blanks" in a) || !a.blanks.length || a.blanks.some((x) => !x?.trim());
  if (typeof a === "object" && "lines" in a) return !a.lines.length;
  return typeof a !== "object" || !("line" in a) || (!a.line && !a.fix?.trim());
};

/** كل فراغ لحاله. accepted[k] فيها إجابات الفراغ k المقبولة، سطر لكل إجابة */
export function gradeBlanks(q: GradeQ, a: AnswerValue | undefined): boolean[] {
  const mine = typeof a === "object" && a && "blanks" in a ? a.blanks : [];
  return q.accepted.map((x, k) => {
    const v = normCode(mine[k] ?? "", q.caseSensitive);
    return !!v && x.split("\n").some((y) => y.trim() && normCode(y, q.caseSensitive) === v);
  });
}

export function gradeAnswer(q: GradeQ, a: AnswerValue | undefined): boolean {
  if (manual(q.type) || isBlank(q.type, a)) return false; // الكود يصححه المدرس
  if (q.type === "mcq") return a === q.correctIndex;
  if (q.type === "multi")
    return (
      typeof a === "object" &&
      !!a &&
      "picks" in a &&
      [...a.picks].sort().join() === [...(q.x?.right ?? [])].sort().join()
    );
  if (q.type === "output")
    return (
      typeof a === "string" &&
      q.accepted.some((x) => normOutput(x, q.caseSensitive) === normOutput(a, q.caseSensitive))
    );
  if (q.type === "complete") return gradeBlanks(q, a).every(Boolean);
  return (
    typeof a === "object" &&
    a !== null &&
    "line" in a &&
    Number(a.line) === q.errorLine &&
    q.accepted.some((x) => normCode(x, q.caseSensitive) === normCode(a.fix, q.caseSensitive))
  );
}

function distance(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 40) return 99;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** الإجابة الغلط «القريبة» من المقبولة تروح للمدرّس يراجعها */
export function isClose(q: GradeQ, a: AnswerValue | undefined): boolean {
  if (["mcq", "multi", "complete"].includes(q.type) || manual(q.type) || isBlank(q.type, a)) return false;
  if (typeof a === "object" && a && "lines" in a) return false; // أكثر من خطأ: يتصحح على Java
  let mine: string;
  if (q.type === "error") {
    if (typeof a !== "object" || a === null || !("line" in a) || Number(a.line) !== q.errorLine) return false;
    mine = normCode(a.fix, false);
  } else mine = normOutput(String(a), false).replace(/\s/g, "");
  if (!mine || mine.length > 2000) return false;
  return q.accepted.some((x) => {
    const t = q.type === "error" ? normCode(x, false) : normOutput(x, false).replace(/\s/g, "");
    return distance(mine, t) <= Math.max(2, Math.ceil(t.length * 0.35));
  });
}
