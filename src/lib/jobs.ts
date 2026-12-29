/** المهام الدورية: تُستدعى من /api/cron أو من npm run cron */
import { and, eq, gte, inArray, isNotNull, isNull, lt, lte, or, sql, not } from "drizzle-orm";
import { courses, db, enrollments, items, mediaAssets, users, waitlist, itemOff } from "@/db";
import { freshTrees, publicTree, readiness } from "./content";
import { env, siteUrl } from "./env";
import { addDays, daysUntil, days, elements, fdate, today } from "./fmt";
import { refreshAsset } from "./media";
import { audience, notify, sendEmail, sendSms } from "./messaging";
import { closeOverdue } from "./quiz";

const BATCH = 100,
  TRIES = 3;
/** اللي ضغطوا «نبّهني إذا نزلت»: أول ما ينزل أول درس يوصلهم، مرة وحدة */
export async function tellWaiting() {
  let sent = 0;
  for (const c of await db.select().from(courses)) {
    const l = await db
      .select()
      .from(waitlist)
      .where(
        and(
          eq(waitlist.courseId, c.id),
          isNull(waitlist.sentAt),
          lt(waitlist.tries, TRIES),
          // بدون مزوّد حقيقي ما نعتبرها انرسلت: تبقى تنتظر لين يرتبط، واللي له حساب يكفيه إشعار الموقع
          or(
            and(isNotNull(waitlist.userId), isNull(waitlist.toldAt)),
            env.sms() === "console" ? undefined : eq(waitlist.via, "phone"),
            env.email() === "console" ? undefined : eq(waitlist.via, "email"),
          ),
        ),
      )
      .orderBy(waitlist.createdAt)
      .limit(BATCH);
    if (!l.length || c.hidden || readiness(await publicTree(c)).soon) continue;
    const text = `نزلت أول دروس ${c.name} في ديتيلز`,
      path = `/courses/${c.slug}`;
    const mine = l.filter((w) => w.userId && !w.toldAt);
    if (mine.length) {
      await db
        .update(waitlist)
        .set({ toldAt: new Date() })
        .where(
          inArray(
            waitlist.id,
            mine.map((w) => w.id),
          ),
        );
      await notify([...new Set(mine.map((w) => w.userId!))], "reply", text, path);
    }
    for (const w of l) {
      if ((w.via === "phone" ? env.sms() : env.email()) === "console") continue;
      // نحجزها قبل الإرسال عشان ما تنرسل مرتين لو اشتغلت المهمة مرتين
      const [got] = await db
        .update(waitlist)
        .set({ sentAt: new Date(), tries: w.tries + 1 })
        .where(and(eq(waitlist.id, w.id), isNull(waitlist.sentAt)))
        .returning();
      if (!got) continue;
      try {
        if (w.via === "phone") await sendSms(w.contact, `${text}\n${siteUrl()}${path}`);
        else
          await sendEmail(w.contact, text, `${text}. افتح المادة وشوف دروسها.`, {
            label: "افتح المادة",
            path,
          });
        sent++;
      } catch (e) {
        console.error("waitlist", w.id, e);
        await db.update(waitlist).set({ sentAt: null }).where(eq(waitlist.id, w.id));
      }
    }
  }
  return sent;
}

export async function runJobs() {
  const day = today();
  await db
    .update(items)
    .set({ status: "published" })
    .where(and(eq(items.status, "scheduled"), lte(items.publishOn, day)));

  freshTrees();

  // محتوى جديد: إشعار واحد مجمّع لكل مادة بدل إشعار لكل درس
  const fresh = await db
    .update(items)
    .set({ notifiedAt: new Date() })
    .where(and(eq(items.status, "published"), isNull(items.notifiedAt), not(itemOff())))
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

  const waiters = await tellWaiting().catch((e) => (console.error("waitlist", e), 0));
  const closed = await closeOverdue();
  await db.execute(sql`delete from otp_codes where created_at < now() - interval '2 days'`);
  await db.execute(sql`delete from rate_limits where reset_at < now() - interval '1 day'`);
  await db.execute(sql`delete from sessions where expires_at < now()`);
  await db.execute(sql`delete from login_events where created_at < now() - interval '90 days'`);
  await db.execute(sql`delete from notifications where created_at < now() - interval '180 days'`);
  await db.execute(sql`delete from waitlist where sent_at < now() - interval '30 days'`);
  await db.execute(sql`delete from contact_messages where done_at < now() - interval '1 year'`);
  return { published: fresh.length, reminded: ending.length, closedAttempts: closed, waitlist: waiters };
}
