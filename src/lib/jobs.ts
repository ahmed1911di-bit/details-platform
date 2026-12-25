/** المهام الدورية: تُستدعى من /api/cron أو من npm run cron */
import { and, eq, inArray, isNull, lte, sql, gte } from "drizzle-orm";
import { courses, db, enrollments, items, mediaAssets, users } from "@/db";
import { addDays, daysUntil, days, elements, fdate, today } from "./fmt";
import { refreshAsset } from "./media";
import { audience, notify, sendEmail } from "./messaging";
import { closeOverdue } from "./quiz";

export async function runJobs() {
  const day = today();
  await db
    .update(items)
    .set({ status: "published" })
    .where(and(eq(items.status, "scheduled"), lte(items.publishOn, day)));

  // محتوى جديد: إشعار واحد مجمّع لكل مادة بدل إشعار لكل درس
  const fresh = await db
    .update(items)
    .set({ notifiedAt: new Date() })
    .where(and(eq(items.status, "published"), isNull(items.notifiedAt)))
    .returning({ id: items.id, title: items.title, courseId: items.courseId });
  for (const c of await db.select().from(courses)) {
    const l = fresh.filter((f) => f.courseId === c.id);
    if (!l.length) continue;
    const text =
      l.length === 1
        ? `نزل درس جديد في ${c.name}: ${l[0].title}`
        : `نزل محتوى جديد في ${c.name}: ${elements(l.length)}`;
    await notify(
      await audience(c.id),
      "content",
      text,
      l.length === 1 ? `/lesson/${l[0].id}` : `/courses/${c.slug}`,
    );
  }

  // تذكير قبل انتهاء الصلاحية بأسبوع: داخل الموقع وبالبريد
  const ending = await db
    .select({ e: enrollments, c: courses, u: users })
    .from(enrollments)
    .innerJoin(courses, eq(courses.id, enrollments.courseId))
    .innerJoin(users, eq(users.id, enrollments.userId))
    .where(
      and(
        isNull(enrollments.revokedAt),
        isNull(enrollments.remindedAt),
        gte(enrollments.expiresOn, day),
        lte(enrollments.expiresOn, addDays(day, 7)),
      ),
    );
  for (const { e, c, u } of ending) {
    const n = daysUntil(e.expiresOn);
    const text = `${n === 0 ? "اليوم آخر يوم" : `باقي ${days(n)}`} على انتهاء صلاحية ${c.name} (${fdate(e.expiresOn)})`;
    await db.update(enrollments).set({ remindedAt: new Date() }).where(eq(enrollments.id, e.id));
    await notify([u.id], "expiry", text, "/my");
    if (u.email && u.notifyExpiry && !u.deletedAt)
      await sendEmail(u.email, `تذكير: صلاحية ${c.name}`, text, { label: "افتح لوحتي", path: "/my" }).catch(
        console.error,
      );
  }

  const waiting = await db
    .select()
    .from(mediaAssets)
    .where(inArray(mediaAssets.status, ["processing"]));
  for (const a of waiting) await refreshAsset(a).catch(console.error);

  const closed = await closeOverdue();
  await db.execute(sql`delete from otp_codes where created_at < now() - interval '2 days'`);
  await db.execute(sql`delete from rate_limits where reset_at < now() - interval '1 day'`);
  await db.execute(sql`delete from sessions where expires_at < now()`);
  await db.execute(sql`delete from login_events where created_at < now() - interval '90 days'`);
  await db.execute(sql`delete from notifications where created_at < now() - interval '180 days'`);
  return { published: fresh.length, reminded: ending.length, closedAttempts: closed };
}
