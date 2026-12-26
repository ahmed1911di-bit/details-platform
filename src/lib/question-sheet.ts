import { and, eq, inArray } from "drizzle-orm";
import { db, items } from "@/db";
import { bad } from "./api";
import { toBQ } from "./bank-q";
import { javaOn, tryQuestion } from "./jgrade";
import { kindOf, QKIND, QTYPE, shortTitle } from "./labels";
import { tidy } from "./question";
import { BANK_COLS, parseAbout, parseRow, Q_COLS } from "./quiz-import";
import { readXlsx } from "./xlsx";

const plain = (t: string) => t.toLowerCase().replace(/[\s()|\-_]+/g, "");
/** يقرأ ملف الأسئلة صف صف، ويقول وش مشكلة كل صف ما ينضاف. bank: معه أعمدة التشابتر والأهمية */
export async function readSheet(b64: string, courseId: string, bank: boolean) {
  const [head = [], ...body] = readXlsx(new Uint8Array(Buffer.from(b64, "base64"))),
    nice = (x: string) => x.replace(/\s/g, ""),
    at = new Map([...Q_COLS, ...BANK_COLS].map((c) => [c, head.findIndex((h) => nice(h) === nice(c))]));
  const lost = ["النوع", "السؤال", "الإجابة"].filter((c) => at.get(c)! < 0);
  if (lost.length) throw bad(`الأعمدة الناقصة في الملف: ${lost.join("، ")}. نزّل النموذج وعبّيه.`);
  if (!body.length) throw bad("الملف ما فيه أسئلة");
  const top = bank ? 500 : 200;
  if (body.length > top) throw bad(`الحد الأعلى ${top} سؤال في الملف الواحد`);
  const lessons = await db
    .select({ id: items.id, title: items.title })
    .from(items)
    .where(and(eq(items.courseId, courseId), inArray(items.type, ["video", "text"])));
  return body.map((r, k) => {
    const cell = (c: string) => (at.get(c)! < 0 ? "" : (r[at.get(c)!] ?? "")).trim(),
      n = k + 2,
      fail = (type: string, prompt: string, problem: string) => ({
        n,
        type,
        prompt,
        problem,
        note: "",
        q: null,
      });
    const x = parseRow(cell),
      about = parseAbout(cell);
    if ("problem" in x) return fail(cell("النوع"), cell("السؤال"), x.problem);
    if (bank && "problem" in about) return fail(QTYPE[x.q.type], x.q.prompt, about.problem!);
    const found = x.q.lessons.map((t) =>
        lessons.find((l) => plain(l.title) === plain(t) || plain(shortTitle(l.title)) === plain(t)),
      ),
      gone = x.q.lessons.filter((_, j) => !found[j]);
    try {
      const { lessons: _l, ...q } = tidy(x.q);
      return {
        n,
        type: QKIND[kindOf(q)],
        prompt: q.prompt,
        problem: "",
        note: gone.length ? `ما لقينا درس: ${gone.join("، ")}` : "",
        q: {
          ...q,
          about: "about" in about ? about.about : null,
          lessonIds: found
            .filter((l) => !!l)
            .map((l) => l.id)
            .slice(0, 10),
        },
      };
    } catch (e) {
      return fail(QTYPE[x.q.type], x.q.prompt, (e as Error).message);
    }
  });
}
type Good = NonNullable<Awaited<ReturnType<typeof readSheet>>[number]["q"]>;
/** يشغّل أكواد الملف مع إجاباتها ويحفظ مخرجها للتصحيح. اللي ما يلحق في الوقت يتصحح بدون مخرج */
export async function warm(l: Good[]) {
  if (!javaOn()) return;
  const end = Date.now() + 20_000,
    todo = l.filter((q) => q.type === "complete" || (q.type === "code" && q.accepted[0]));
  const work = async () => {
    for (let q = todo.shift(); q && Date.now() < end; q = todo.shift()) {
      const t = await tryQuestion(toBQ({ id: "", ...q, caseSensitive: true }));
      if (t?.ok && t.ro !== undefined) q.x.ro = t.ro;
    }
  };
  await Promise.all([work(), work(), work()]);
}
