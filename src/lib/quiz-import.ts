/** رفع أسئلة الاختبار من Excel: كل صف سؤال */
import type { QExtra } from "./bank-types";
import { BLANK, blanksOf, LEVELS, QTYPE, type Level, type QType } from "./labels";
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
/** أعمدة زيادة لملف البنك */
export const BANK_COLS = ["التشابتر", "الأهمية", "المصدر", "من الفاينل"];
export type QRow = {
  look: "" | "tf" | "scn";
  x: QExtra;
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
const KINDS: [RegExp, QType | "tf" | "scn"][] = [
  [/اكثر من|عده اجابات|multi/, "multi"],
  [/سيناريو|scenario/, "scn"],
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
  const type: QType = kind === "tf" || kind === "scn" ? "mcq" : kind,
    right = cell("الإجابة"),
    code = cell("الكود").replace(/\r|_x000D_/g, "");
  const q: QRow = {
    type,
    look: kind === "tf" || kind === "scn" ? kind : "",
    x: {},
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
  if (type === "multi") {
    q.options = [1, 2, 3, 4, 5, 6].map((n) => cell(`الخيار ${n}`)).filter(Boolean);
    if (q.options.length < 2) return { problem: "يحتاج خيارين على الأقل" };
    const l = many(right).map((r) => {
      const k = q.options.indexOf(r),
        n = Number(r);
      return k >= 0 ? k : Number.isInteger(n) && n >= 1 && n <= q.options.length ? n - 1 : -1;
    });
    if (!l.length || l.includes(-1))
      return { problem: "الإجابة أرقام الخيارات الصحيحة، وبينها ||. مثل 1 || 3" };
    q.x.right = [...new Set(l)].sort((a, b) => a - b);
    q.correctIndex = q.x.right[0];
    return { q };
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
  const nums = many(cell("سطر الخطأ")).map(Number);
  if (type === "error" && nums.length > 1) {
    const L = code.split("\n");
    if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > L.length))
      return { problem: "فيه رقم سطر خطأ خارج الكود" };
    if (nums.length !== q.accepted.length)
      return { problem: `فيه ${nums.length} أسطر خطأ و${q.accepted.length} تصحيح. اكتب تصحيح لكل سطر` };
    q.x.errs = nums.map((n, k) => ({
      l: [n],
      f: q.accepted[k],
      p: { [n]: (/^\s*/.exec(L[n - 1])?.[0] ?? "") + q.accepted[k] },
    }));
    q.errorLine = nums[0];
    q.accepted = [q.accepted[0]];
    return { q };
  }
  if (type === "error") {
    q.errorLine = Number(cell("سطر الخطأ"));
    if (!Number.isInteger(q.errorLine) || q.errorLine < 1 || q.errorLine > code.split("\n").length)
      return { problem: "رقم سطر الخطأ ناقص أو خارج الكود" };
  }
  return { q };
}

/** أعمدة البنك: التشابتر والأهمية والمصدر */
export function parseAbout(cell: (col: string) => string) {
  const ch = /\d+/.exec(cell("التشابتر"))?.[0],
    lv = flat(cell("الأهمية")),
    sources = many(cell("المصدر"));
  const level: Level | undefined = !lv
    ? "mid"
    : (Object.keys(LEVELS) as Level[]).find((k) => flat(LEVELS[k].label) === lv);
  if (!level)
    return {
      problem: `الأهمية وحدة من: ${Object.values(LEVELS)
        .map((l) => l.label)
        .join("، ")}`,
    };
  const fin = flat(cell("من الفاينل"));
  return {
    about: {
      chapter: ch ? +ch : null,
      level,
      sources: sources.map((s) => s.slice(0, 120)).slice(0, 12),
      inFinal: fin ? /^(نعم|ايه|اي|صح|yes|1)/.test(fin) : sources.some((s) => /final|فاينل/i.test(s)),
    },
  };
}
/** نموذج جاهز فيه مثال لكل نوع، وورقة تشرح الأعمدة */
export const quizTemplate = (bank = false): SheetData[] => {
  const l: SheetData[] = [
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
          QTYPE.multi,
          "أي وحدة من هذي primitive؟",
          "",
          "int",
          "String",
          "double",
          "Integer",
          "",
          "",
          "1 || 3",
          "",
          1,
          "String و Integer كلاسات.",
          "",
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
        ["النوع", `واحد من: ${Object.values(QTYPE).join("، ")}، صح أو خطأ، سيناريو`],
        ["السؤال", "نص السؤال. إذا فيه كود قصير حطه بين علامتي ` مثل `extends`"],
        [
          "الكود",
          `اضغط Alt مع Enter عشان تنزل سطر داخل الخلية. في «${QTYPE.complete}» حط ${BLANK} مكان كل فراغ`,
        ],
        ["الخيارات", "للاختيار من متعدد والسيناريو وأكثر من إجابة، من خيارين إلى 6"],
        [
          "الإجابة",
          "في الاختيار من متعدد: رقم الخيار أو نصه، وفي أكثر من إجابة صحيحة اكتب أرقامها مثل 1 || 3. إذا فيه أكثر من إجابة مقبولة أو أكثر من فراغ افصل بينها بـ ||. في الكود والمقالي: الحل النموذجي (اختياري)",
        ],
        [
          "سطر الخطأ",
          `رقم السطر، في «${QTYPE.error}» بس. أكثر من خطأ: 3 || 7 وتصحيحاتها في عمود الإجابة بنفس الترتيب`,
        ],
        ["الدرجة", "إذا تركتها فاضية تنحسب 1، وللكود والمقالي 5"],
        ["التلميح", "يطلع في التدريب لما يغلط الطالب"],
        [
          "الدروس",
          "عناوين الدروس اللي تشرح الفكرة، مثل ما هي مكتوبة في الموقع. أكثر من درس افصل بينها بـ ||",
        ],
      ],
    },
  ];
  if (!bank) return l;
  l[0].head = [...Q_COLS, ...BANK_COLS];
  l[0].widths = [...l[0].widths!, 11, 13, 30, 12];
  const about = [
    [3, LEVELS.top.label, "Final Exam 2021 || Quiz 1", "نعم"],
    [3, LEVELS.mid.label, "", ""],
    [4, LEVELS.mid.label, "Midterm 2020", ""],
    [4, LEVELS.low.label, "", ""],
  ];
  l[0].rows = l[0].rows.map((r, k) => [...r, ...about[k % about.length]]);
  l[1].rows.push(
    ["التشابتر", "رقم التشابتر. إذا تركته فاضي ما يطلع في تدريب التشابترات"],
    [
      "الأهمية",
      `وحدة من: ${Object.values(LEVELS)
        .map((x) => x.label)
        .join("، ")}. الفاضية تنحسب «${LEVELS.mid.label}»`,
    ],
    ["المصدر", "من وين السؤال، مثل Final Exam 2021. أكثر من مصدر افصل بينها بـ ||"],
    ["من الفاينل", "نعم أو لا. الفاضية: نعرفها من المصدر إذا مكتوب فيه Final"],
  );
  return l;
};
