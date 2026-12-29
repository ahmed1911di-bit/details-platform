import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { db, inOneTx, undoOps } from "@/db";
import { bad } from "./api";
import { audit } from "./audit";

/**
 * عمليات لوحة التحكم اللي لها زر تراجع. ما يدخل فيها: الاسترداد وتفعيل المجموعات (فلوس)،
 * وحذف ملف من المكتبة (الملف نفسه انحذف)، والمساعدون، وتسجيل خروج الأجهزة.
 */
const UNDOABLE = new Set(
  `contentHide chapterAdd sectionAdd sectionRename sectionDelete sectionOrder folderAdd folderSave folderDelete folderOrder dividerAdd dividerSave dividerDelete itemAdd itemSave itemDelete itemMove itemsMove publishMany
stampsSave filesSave javaUpload javaSave codeGroupsSave javaOrder javaDelete examSave examPack cloneCourse cloneActivate cloneDelete mediaRename bulkImport quizSettings quizAdd quizPlace questionSave questionDelete questionOrder
annAdd annSave annDelete planSave planDelete examDateSave examDateDelete askSave askDelete codeGrade answerReject surveyAdd surveyEdit surveyDelete grant revoke suspend termAdd termSave extendAll extendOne
couponAdd couponToggle couponSave mediaPlace mediaMove mediaSort mediaFolderAdd mediaFolderSave mediaFolderDelete marketerSave marketerDelete questionsImport bankQSave bankQCopy bankQBulk bankQDelete bankToQuiz quizToBank bankExamSave bankExamDelete bankToExam bankFree bankCtl bankQMove bankExamOrder bankExamCopy bankExamSet bankImport courseAdd courseShow courseDelete siteSave homeSave homeRestore courseSave faqSave legalSave testimonialAdd testimonialDelete`.split(
    /\s+/,
  ),
);
export const canUndo = (name: string) => UNDOABLE.has(name);
const DAYS = 7;
type Op = { id: string; label: string };

/** op: وش انحفظ وتقدر تتراجع عنه. فاضي = العملية ما غيرت شي ينرجع */
export const undoable = <T>(userId: string, run: () => Promise<T>) =>
  inOneTx(async (box): Promise<{ r: T; op: Op | null }> => {
    const op = randomUUID();
    await db.execute(sql`select set_config('app.op', ${op}, true)`);
    const r = await run();
    await db.execute(sql`select set_config('app.op', '', true)`);
    const [{ n }] = await db.execute<{ n: number }>(
      sql`select count(*)::int as n from undo_rows where op = ${op}`,
    );
    let out: Op | null = null;
    if (n) {
      out = { id: op, label: (box.label || "آخر ترتيب").slice(0, 160) };
      await db.delete(undoOps).where(and(eq(undoOps.userId, userId), isNotNull(undoOps.undoneAt)));
      await db.insert(undoOps).values({ ...out, userId });
      await db.execute(sql`delete from undo_ops where created_at < now() - make_interval(days => ${DAYS})`);
      await db.execute(sql`delete from undo_rows where created_at < now() - make_interval(days => ${DAYS})`);
    }
    return { r, op: out };
  });

const mine = (userId: string) =>
  and(eq(undoOps.userId, userId), gt(undoOps.createdAt, sql`now() - make_interval(days => ${DAYS})`));
type Q = Pick<typeof db, "select">;
/** آخر عملية تقدر تتراجع عنها، وآخر تراجع تقدر تعيده (يروح أول ما تسوي عملية جديدة) */
export async function history(userId: string, q: Q = db) {
  const [last] = await q
    .select()
    .from(undoOps)
    .where(and(mine(userId), isNull(undoOps.undoneAt)))
    .orderBy(desc(undoOps.createdAt))
    .limit(1);
  const [back] = await q
    .select()
    .from(undoOps)
    .where(and(mine(userId), isNotNull(undoOps.undoneAt)))
    .orderBy(asc(undoOps.createdAt))
    .limit(200)
    .then((l) => l.filter((o) => !last || o.createdAt > last.createdAt).slice(0, 1));
  return {
    undo: last ? { id: last.id, label: last.label } : null,
    redo: back ? { id: back.id, label: back.label } : null,
  };
}

const step =
  (way: "undo" | "redo") => async (user: { id: string; name: string | null; role: string }, id: string) => {
    try {
      return await db.transaction(async (tx) => {
        await tx.execute(sql`select 1 from users where id = ${user.id} for update`);
        const o = (await history(user.id, tx))[way];
        if (!o || o.id !== id) throw bad("تغيّرت آخر عملية. حدّث الصفحة وجرّب مرة ثانية.");
        await tx.execute(
          way === "undo" ? sql`select undo_apply(${id}::uuid)` : sql`select redo_apply(${id}::uuid)`,
        );
        await tx
          .update(undoOps)
          .set({ undoneAt: way === "undo" ? new Date() : null })
          .where(eq(undoOps.id, id));
        await audit(user, way === "undo" ? "تراجع عن عملية" : "أعاد عملية", o.label, tx);
        return { label: o.label };
      });
    } catch (e) {
      if (
        /undo_conflict|violates|duplicate key/.test(
          `${(e as Error).message} ${((e as Error).cause as Error)?.message ?? ""}`,
        )
      )
        throw bad(
          way === "undo"
            ? "ما نقدر نتراجع عن هذه العملية، لأن نفس الشيء تعدّل بعدها."
            : "ما نقدر نعيد هذه العملية، لأن نفس الشيء تعدّل بعدها.",
        );
      throw e;
    }
  };
export const undoLast = step("undo"),
  redoLast = step("redo");
