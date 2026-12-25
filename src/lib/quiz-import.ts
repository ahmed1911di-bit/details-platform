/** رفع أسئلة الاختبار من Excel: كل صف سؤال */
import { BLANK, blanksOf, QTYPE, type QType } from "./labels";
import type { SheetData } from "./xlsx";

export const Q_COLS = [
  "النوع",
  "السؤال",
  "الكود",
  "الخيار 1",
  "الخيار 2",
  "الخيار 3",
  "الخيار 4",
  "الخيار 5",
  "الخيار 6",
  "الإجابة",
  "سطر الخطأ",
  "الدرجة",
  "شرح الحل",
  "التلميح",
  "الدروس",
];
export type QRow = {
  type: QType;
  prompt: string;
  code: string;
  options: string[];
  correctIndex: number;
  errorLine: number;
  accepted: string[];
  points: number;
  explanation: string;
  hint: string;
  lessons: string[];
};
const flat = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u064b-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();
const KINDS: [RegExp, QType | "tf"][] = [
  [/صح(يح)?\s*(او|ام|و|\/|-)?\s*(خطا|غلط)|true/, "tf"],
  [/اختيار|خيارات|mcq/, "mcq"],
  [/مخرج|اوتبوت|output/, "output"],
  [/خطا|ايرور|error/, "error"],
  [/اكمل|فراغ|complete/, "complete"],
  [/اكتب.*كود|كتابه كود|^كود$|code/, "code"],
  [/مقالي|essay/, "essay"],
];
/** أكثر من إجابة في نفس الخلية: كل وحدة في سطر، أو بينها || */
const many = (s: string) =>
  s
    .split(/\s*\|\|\s*/)
    .map((x) => x.trim())
    .filter(Boolean);

/** يفهم صف واحد. يرجع السؤال أو سبب المشكلة */
export function parseRow(cell: (col: string) => string): { q: QRow } | { problem: string } {
  const t = flat(cell("النوع")),
    kind = KINDS.find(([r]) => r.test(t))?.[1];
  if (!kind) return { problem: t ? `النوع «${cell("النوع")}» غير معروف` : "النوع فاضي" };
  const type: QType = kind === "tf" ? "mcq" : kind,
    right = cell("الإجابة"),
    code = cell("الكود").replace(/\r|_x000D_/g, "");
  const q: QRow = {
    type,
    prompt: cell("السؤال"),
    code,
    options: [],
    correctIndex: 0,
    errorLine: 0,
    accepted: [],
    points: 1,
    explanation: cell("شرح الحل"),
    hint: cell("التلميح"),
    lessons: cell("الدروس")
      .split(/\s*(?:\|\||\n|؛|;)\s*/)
      .filter(Boolean),
  };
  const pts = cell("الدرجة");
  if (pts) {
    q.points = Number(pts);
    if (!Number.isInteger(q.points) || q.points < 1 || q.points > 100)
      return { problem: "الدرجة رقم من 1 إلى 100" };
  } else if (type === "code" || type === "essay") q.points = 5;
  if (!q.prompt) {
    const d = {
      output: "اكتب مخرج الكود:",
      complete: "أكمل الفراغات في الكود:",
      error: "في أي سطر الخطأ؟ واكتب السطر بعد التصحيح:",
    } as Partial<Record<QType, string>>;
    if (!d[type]) return { problem: "نص السؤال فاضي" };
    q.prompt = d[type]!;
  }
  if (type === "mcq") {
    q.options =
      kind === "tf" ? ["صح", "خطأ"] : [1, 2, 3, 4, 5, 6].map((n) => cell(`الخيار ${n}`)).filter(Boolean);
    if (q.options.length < 2) return { problem: "يحتاج خيارين على الأقل" };
    if (!right) return { problem: "الإجابة فاضية" };
    const f = flat(right),
      n = Number(right);
    q.correctIndex =
      kind === "tf"
        ? /^(صح|صحيح|true|1)$/.test(f)
          ? 0
          : /^(خطا|غلط|false|0|2)$/.test(f)
            ? 1
            : -1
        : q.options.findIndex((o) => o === right);
    if (q.correctIndex < 0 && kind !== "tf" && Number.isInteger(n) && n >= 1 && n <= q.options.length)
      q.correctIndex = n - 1;
    if (q.correctIndex < 0)
      return { problem: kind === "tf" ? "الإجابة تكون صح أو خطأ" : "الإجابة لازم تكون رقم الخيار أو نصه" };
    return { q };
  }
  if (type === "code" || type === "essay") {
    q.accepted = right ? [right] : [];
    return { q };
  }
  if (!code) return { problem: "الكود فاضي" };
  q.accepted = many(right);
  if (type === "complete") {
    const n = blanksOf(code);
    if (!n) return { problem: `حط ${BLANK} مكان كل فراغ في الكود` };
    if (q.accepted.length !== n)
      return { problem: `فيه ${n} فراغ و${q.accepted.length} إجابة. افصل الإجابات بـ ||` };
    return { q };
  }
  if (!q.accepted.length) return { problem: "الإجابة فاضية" };
  if (type === "error") {
    q.errorLine = Number(cell("سطر الخطأ"));
    if (!Number.isInteger(q.errorLine) || q.errorLine < 1 || q.errorLine > code.split("\n").length)
      return { problem: "رقم سطر الخطأ ناقص أو خارج الكود" };
  }
  return { q };
}

/** نموذج جاهز فيه مثال لكل نوع، وورقة تشرح الأعمدة */
export const quizTemplate = (): SheetData[] => [
  {
    name: "الأسئلة",
    head: Q_COLS,
    widths: [18, 40, 44, 18, 18, 18, 18, 14, 14, 30, 11, 9, 34, 30, 30],
    rows: [
      [
        QTYPE.mcq,
        "أي كلمة تستخدم للوراثة؟",
        "",
        "extends",
        "implements",
        "super",
        "this",
        "",
        "",
        1,
        "",
        1,
        "extends تربط الكلاس الابن بالأب.",
        "الكلمة تجي بعد اسم الكلاس الابن.",
        "",
      ],
      [
        "صح أو خطأ",
        "الـ constructor له نوع إرجاع.",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "خطأ",
        "",
        1,
        "الـ constructor ما له نوع إرجاع.",
        "",
        "",
      ],
      [
        QTYPE.output,
        "اكتب مخرج الكود:",
        "int x = 3;\nSystem.out.println(x * 2);",
        "",
        "",
        "",
        "",
        "",
        "",
        "6",
        "",
        2,
        "",
        "اضرب قيمة x في 2.",
        "",
      ],
      [
        QTYPE.error,
        "",
        "int x = 5\nSystem.out.println(x);",
        "",
        "",
        "",
        "",
        "",
        "",
        "int x = 5;",
        1,
        2,
        "السطر الأول ناقصه فاصلة منقوطة.",
        "",
        "",
      ],
      [
        QTYPE.complete,
        "",
        `class Dog ${BLANK} Animal {\n  Dog() { ${BLANK}(); }\n}`,
        "",
        "",
        "",
        "",
        "",
        "",
        "extends || super",
        "",
        2,
        "",
        "",
        "",
      ],
      [
        QTYPE.code,
        "اكتب method ترجع أكبر رقم في مصفوفة.",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "static int max(int[] a) {\n  int m = a[0];\n  for (int x : a) if (x > m) m = x;\n  return m;\n}",
        "",
        5,
        "",
        "",
        "",
      ],
      [
        QTYPE.essay,
        "وش الفرق بين overloading و overriding؟",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "الأول نفس الاسم بمعاملات مختلفة، والثاني يعيد كتابة method الأب في الابن.",
        "",
        5,
        "",
        "",
        "",
      ],
    ],
  },
  {
    name: "شرح الأعمدة",
    head: ["العمود", "وش تكتب فيه"],
    widths: [18, 100],
    rows: [
      ["النوع", `واحد من: ${Object.values(QTYPE).join("، ")}، صح أو خطأ`],
      ["السؤال", "نص السؤال. إذا فيه كود قصير حطه بين علامتي ` مثل `extends`"],
      [
        "الكود",
        `اضغط Alt مع Enter عشان تنزل سطر داخل الخلية. في «${QTYPE.complete}» حط ${BLANK} مكان كل فراغ`,
      ],
      ["الخيارات", "للاختيار من متعدد بس، من خيارين إلى 6"],
      [
        "الإجابة",
        "في الاختيار من متعدد: رقم الخيار أو نصه. إذا فيه أكثر من إجابة مقبولة أو أكثر من فراغ افصل بينها بـ ||. في الكود والمقالي: الحل النموذجي (اختياري)",
      ],
      ["سطر الخطأ", `رقم السطر، في «${QTYPE.error}» بس`],
      ["الدرجة", "إذا تركتها فاضية تنحسب 1، وللكود والمقالي 5"],
      ["التلميح", "يطلع في التدريب لما يغلط الطالب"],
      ["الدروس", "عناوين الدروس اللي تشرح الفكرة، مثل ما هي مكتوبة في الموقع. أكثر من درس افصل بينها بـ ||"],
    ],
  },
];
