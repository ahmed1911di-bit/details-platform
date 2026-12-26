import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, mediaAssets, pics, questions } from "@/db";
import { bad } from "./api";
import { toBQ } from "./bank-q";
import type { QExtra } from "./bank-types";
import { cleanCode } from "./java";
import { javaOn, tryQuestion } from "./jgrade";
import { blanksOf, QTYPE, type QType } from "./labels";
import { regrade } from "./quiz";

type Row = typeof questions.$inferSelect;
const id = z.uuid("معرّف غير صحيح");

/** خانات السؤال كما ترسلها نافذة التعديل، للكويز وللبنك */
export const qBody = {
  type: z.enum(Object.keys(QTYPE) as [QType, ...QType[]]),
  look: z.enum(["", "tf", "scn"]).default(""),
  answerMode: z.enum(["text", "file", "both"]).default("both"),
  fileMediaId: id.nullable().default(null),
  prompt: z.string().trim().max(3000),
  code: z.string().max(20_000).default(""),
  options: z.array(z.string().trim().max(1000)).max(8).default([]),
  correctIndex: z.number().int().min(0).max(7).default(0),
  errorLine: z.number().int().min(0).max(9999).default(0),
  accepted: z.array(z.string().max(5000)).max(40).default([]),
  caseSensitive: z.boolean().default(true),
  explanation: z.string().trim().max(5000).default(""),
  hint: z.string().trim().max(1000).default(""),
  lessonIds: z.array(id).max(10, "الحد الأعلى 10 دروس للسؤال").default([]),
  x: z
    .object({
      img: z
        .object({
          q: z.array(id).max(4, "الحد الأعلى 4 صور للسؤال").optional(),
          o: z.array(id.nullable()).max(8).optional(),
          ex: z.array(id).max(4, "الحد الأعلى 4 صور للشرح").optional(),
        })
        .optional(),
      right: z.array(z.number().int().min(0).max(7)).max(8).optional(),
      errs: z
        .array(
          z.object({
            l: z.array(z.number().int().min(1).max(9999)).min(1).max(8),
            f: z.string().max(1000),
            ex: z.string().trim().max(1000).optional(),
          }),
        )
        .max(12, "الحد الأعلى 12 خطأ في السؤال")
        .optional(),
      exp: z.string().max(5000).optional(),
      bw: z.array(z.string().trim().max(500)).max(40).optional(),
      rub: z.array(z.string().trim().max(300)).max(20, "الحد الأعلى 20 نقطة").optional(),
      test: z.string().max(10_000).optional(),
      show: z.literal(1).optional(),
    })
    .default({}),
};
export const qPoints = z.number().int("الدرجة رقم صحيح").min(1, "أقل درجة 1").max(100).default(1);
export type QBody = z.infer<z.ZodObject<typeof qBody>>;

const manualQ = (t: string) => t === "code" || t === "essay";
/** يرتب السؤال ويتأكد إنه كامل. نفس الفحص للإضافة اليدوية وللرفع من Excel */
export function tidy<
  T extends {
    type: QType;
    prompt: string;
    code: string;
    options: string[];
    correctIndex: number;
    errorLine: number;
    accepted: string[];
    fileMediaId?: string | null;
    x?: QExtra;
  },
>(v: T): T {
  const pic = !!v.x?.img?.q?.length;
  v.code = cleanCode(v.code).replace(/\s+$/, "");
  if (v.type !== "code") v.fileMediaId = null;
  if (!v.prompt && !pic) {
    if (!v.fileMediaId)
      throw bad(v.type === "code" ? "اكتب السؤال أو ارفع ملفه أو صورته" : "اكتب نص السؤال أو ارفع صورته");
    v.prompt = "حل السؤال اللي في الملف";
  }
  if (v.type === "complete") {
    const n = blanksOf(v.code);
    if (!n) throw bad("حدد فراغ واحد على الأقل داخل الكود");
    if (n > 40) throw bad("الحد الأعلى 40 فراغ في السؤال");
    v.accepted = v.accepted.slice(0, n).map((a) =>
      cleanCode(a)
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean)
        .join("\n"),
    );
    if (v.accepted.length < n || v.accepted.some((a) => !a)) throw bad("اكتب إجابة كل فراغ");
  } else v.accepted = v.accepted.map(cleanCode).filter((a) => a.trim());
  if (v.type === "mcq" || v.type === "multi") {
    const o = v.x?.img?.o ?? [];
    if (v.options.length < 2 || v.options.some((t, k) => !t && !o[k]))
      throw bad("اكتب خيارين على الأقل بدون خيارات فاضية");
    if (v.type === "mcq" && v.correctIndex >= v.options.length) throw bad("حدد الخيار الصحيح");
    if (v.type === "multi" && !v.x?.right?.some((k) => k < v.options.length))
      throw bad("حدد الإجابات الصحيحة");
  } else if (!manualQ(v.type)) {
    // المخرج ممكن يكون كوده في صورة
    if (!v.code && !(v.type === "output" && pic)) throw bad("السؤال يحتاج كود");
    if (!v.accepted.length) throw bad("أضف إجابة مقبولة واحدة على الأقل");
    if (v.type === "error" && (v.errorLine < 1 || v.errorLine > v.code.split("\n").length))
      throw bad("رقم سطر الخطأ خارج الكود");
  }
  return v;
}

const blankImg = (i: QExtra["img"]) => {
  const q = i?.q?.length ? i.q : undefined,
    o = i?.o?.some(Boolean) ? i.o : undefined,
    ex = i?.ex?.length ? i.ex : undefined;
  return q || o || ex ? { q, o, ex } : undefined;
};
const clean = (x: QExtra): QExtra =>
  Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined)) as QExtra;

/** يجهز السؤال للحفظ: يفحصه، ويجربه على Java، ويبقي بيانات التصحيح القديمة إذا ما تغير الكود */
export async function build(v: QBody, old: Row | null) {
  const given = v.x,
    was = old?.x ?? {},
    L = cleanCode(v.code).split("\n");
  if (v.type !== "mcq") v.look = "";
  if (v.look === "tf") {
    v.options = v.options.length === 2 ? v.options : ["صح", "خطأ"];
    v.correctIndex = Math.min(1, v.correctIndex);
  }
  const x: QExtra = {
    img: blankImg(given.img),
    exp: given.exp?.trimEnd() || undefined,
    fig: was.fig,
    grp: was.grp,
    gi: was.gi,
  };
  if (v.type === "multi") {
    x.right = [...new Set(given.right)].sort((a, b) => a - b);
    v.correctIndex = x.right[0] ?? 0;
  }
  if (v.type === "error" && given.errs) {
    if (!given.errs.length) throw bad("أضف خطأ واحد على الأقل");
    x.errs = given.errs.map((e, k) => {
      const f = cleanCode(e.f).trimEnd(),
        same = was.errs?.find((o) => o.l[0] === e.l[0] && o.f.trim() === f.trim());
      if (e.l.some((l) => l > L.length)) throw bad(`الخطأ ${k + 1}: رقم السطر خارج الكود`);
      if (same && cleanCode(v.code).trimEnd() === old?.code)
        return { ...same, l: e.l, ex: e.ex || undefined };
      if (f.trim() === L[e.l[0] - 1].trim()) throw bad(`الخطأ ${k + 1}: التصحيح نفس السطر الأصلي`);
      return {
        l: [...new Set(e.l)],
        f: f.trim() ? f : "احذف السطر",
        p: { [e.l[0]]: f.trim() ? indent(f, L[e.l[0] - 1]) : null },
        ex: e.ex || undefined,
      };
    });
    v.errorLine = x.errs[0].l[0];
    v.accepted = [x.errs[0].f];
  }
  if (v.type === "complete") x.bw = given.bw?.some(Boolean) ? given.bw : undefined;
  if (v.type === "code") {
    x.rub = given.rub?.filter(Boolean);
    if (!x.rub?.length) x.rub = undefined;
    x.test = given.test?.trim() ? cleanCode(given.test).trimEnd() : undefined;
    x.show = given.show;
  }
  const { x: _x, ...rest } = v;
  const set = tidy({ ...rest, x });
  if (
    set.fileMediaId &&
    (await db.select().from(mediaAssets).where(eq(mediaAssets.id, set.fileMediaId)))[0]?.kind !== "pdf"
  )
    throw bad("ورقة السؤال لازم تكون PDF");
  const used = [
    ...(x.img?.q ?? []),
    ...(x.img?.ex ?? []),
    ...(x.img?.o ?? []).filter((i) => !!i),
  ] as string[];
  if (
    used.length &&
    (await db.select({ id: pics.id }).from(pics).where(inArray(pics.id, used))).length < new Set(used).size
  )
    throw bad("فيه صورة ما اكتمل رفعها. ارفعها مرة ثانية.");

  // نفس الكود ونفس الجواب: التجربة القديمة تكفي
  const still =
    !!old &&
    old.type === set.type &&
    old.code === set.code &&
    JSON.stringify(old.accepted) === JSON.stringify(set.accepted) &&
    JSON.stringify(was.rub ?? []) === JSON.stringify(x.rub ?? []) &&
    (was.test ?? "") === (x.test ?? "") &&
    was.show === x.show;
  let note = "",
    ok = true;
  if (still) Object.assign(x, { ro: was.ro, unc: was.unc, jt: was.jt });
  else if (
    javaOn() &&
    ["output", "error", "complete", "code"].includes(set.type) &&
    (set.code || set.accepted[0])
  ) {
    if (set.type !== "code" || set.accepted[0]) {
      const t = await tryQuestion(toBQ({ id: "", ...set, x }));
      if (!t) note = "انحفظ، وما قدرنا نجربه على Java الحين.";
      else {
        ok = t.ok;
        note = t.note;
        if (set.type === "output" && t.ro !== undefined && t.ok) {
          const same = (a: string) => a.replace(/\s+/g, " ").trim() === t.ro!.replace(/\s+/g, " ").trim();
          if (!set.accepted.some(same)) {
            ok = false;
            note = `Java يطبع غير إجابتك:\n${t.ro}`;
          }
        } else if (t.ok) x.ro = t.ro;
      }
    }
  }
  set.x = clean(x);
  return { set, note, ok };
}
const indent = (f: string, line: string) => (/^\s/.test(f) ? f : (/^\s*/.exec(line)?.[0] ?? "") + f);

/** تعديل سؤال في البنك يعدّل نسخه في الكويزات. درجة كل نسخة تبقى مثل ما هي */
export async function spread(bankId: string, set: Awaited<ReturnType<typeof build>>["set"]) {
  await db.update(questions).set(set).where(eq(questions.id, bankId));
  const l = await db
    .update(questions)
    .set(set)
    .where(and(eq(questions.bankId, bankId), isNull(questions.deletedAt)))
    .returning({ id: questions.id });
  for (const c of l) await regrade(c.id);
  return l.length;
}
/** الخانات اللي تنتقل مع السؤال بين البنك والكويز */
export const contentOf = (q: Row) => ({
  type: q.type,
  look: q.look,
  prompt: q.prompt,
  code: q.code,
  options: q.options,
  correctIndex: q.correctIndex,
  errorLine: q.errorLine,
  accepted: q.accepted,
  caseSensitive: q.caseSensitive,
  explanation: q.explanation,
  hint: q.hint,
  answerMode: q.answerMode,
  fileMediaId: q.fileMediaId,
  lessonIds: q.lessonIds,
  x: q.x,
});
