import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db, inOneTx, undoOps } from "@/db";
import { bad } from "./api";
import { audit } from "./audit";

/**
 * عمليات لوحة التحكم اللي لها زر تراجع. ما يدخل فيها: الاسترداد وتفعيل المجموعات (فلوس)،
 * وحذف ملف من المكتبة (الملف نفسه انحذف)، والمساعدون، وتسجيل خروج الأجهزة.
 */
const UNDOABLE = new Set(`chapterAdd sectionAdd sectionRename sectionDelete sectionOrder folderAdd folderRename folderDelete folderOrder itemAdd itemSave itemDelete itemMove publishMany
stampsSave filesSave javaUpload javaSave javaOrder javaDelete examSave templateSave cloneCourse cloneActivate cloneDelete mediaRename bulkImport quizSettings quizAdd quizPlace questionSave questionDelete questionOrder
annAdd annSave annDelete planAdd examDay planDelete sectionPlanSave askSave askDelete codeGrade answerReject surveyAdd surveyEdit surveyDelete grant revoke suspend termAdd termSave extendAll extendOne
couponAdd couponToggle siteSave courseSave faqSave legalSave testimonialAdd testimonialDelete`.split(/\s+/));
export const canUndo = (name: string) => UNDOABLE.has(name);
const DAYS = 7;

export const undoable = <T>(userId: string, run: () => Promise<T>) => inOneTx(async (box) => {
  const op = randomUUID();
  await db.execute(sql`select set_config('app.op', ${op}, true)`);
  const r = await run();
  await db.execute(sql`select set_config('app.op', '', true)`);
  const [{ n }] = await db.execute<{ n: number }>(sql`select count(*)::int as n from undo_rows where op = ${op}`);
  if (n) {
    await db.insert(undoOps).values({ id: op, userId, label: (box.label || "آخر ترتيب").slice(0, 160) });
    await db.execute(sql`delete from undo_ops where created_at < now() - make_interval(days => ${DAYS})`);
    await db.execute(sql`delete from undo_rows where created_at < now() - make_interval(days => ${DAYS})`);
  }
  return r;
});

const last = (userId: string) => and(eq(undoOps.userId, userId), isNull(undoOps.undoneAt), gt(undoOps.createdAt, sql`now() - make_interval(days => ${DAYS})`));
export const lastOp = async (userId: string) => (await db.select({ id: undoOps.id, label: undoOps.label, at: undoOps.createdAt }).from(undoOps).where(last(userId)).orderBy(desc(undoOps.createdAt)).limit(1))[0] ?? null;

export async function undoLast(user: { id: string; name: string | null; role: string }, id: string) {
  try {
    return await db.transaction(async (tx) => {
      const [o] = await tx.select().from(undoOps).where(last(user.id)).orderBy(desc(undoOps.createdAt)).limit(1).for("update");
      if (!o || o.id !== id) throw bad("تغيّرت آخر عملية. حدّث الصفحة وجرّب مرة ثانية.");
      await tx.execute(sql`select undo_apply(${id}::uuid)`);
      await tx.update(undoOps).set({ undoneAt: new Date() }).where(eq(undoOps.id, id));
      await audit(user, "تراجع عن عملية", o.label, tx);
      return { label: o.label };
    });
  } catch (e) {
    if (/undo_conflict|violates|duplicate key/.test(`${(e as Error).message} ${((e as Error).cause as Error)?.message ?? ""}`)) throw bad("ما نقدر نتراجع عن هذه العملية، لأن نفس الشيء تعدّل بعدها.");
    throw e;
  }
}
