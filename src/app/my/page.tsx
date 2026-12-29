import { PageTop } from "@/components/pagetop";
import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, inArray, isNull, or, sql, ne, not } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Countdown, GroupWait, ItemRow } from "@/components/course";
import { Bd, Empty, Ic, NeedLogin, Ring } from "@/components/ui";
import {
  announcements,
  db,
  favorites,
  items,
  lessonQuestions,
  mistakes,
  notes,
  progress,
  questions,
  itemOff,
} from "@/db";
import { SavedLink } from "@/components/offline";
import { NotifyMe } from "@/components/waitlist";
import { currentUser, isStaff } from "@/lib/auth";
import {
  activeEnrollments,
  allCourses,
  completed,
  courseById,
  coursesWithHidden,
  currentTerm,
  nextExam,
  percent,
  publicTree,
  readiness,
} from "@/lib/content";
import { paceOf } from "@/lib/pace";
import { pendingGroups } from "@/lib/groups";
import { splitTitle } from "@/lib/labels";
import { clock, days, daysUntil, fdate, questionsN, count } from "@/lib/fmt";
export const metadata: Metadata = { title: "لوحتي", robots: { index: false } };

export default async function My() {
  const user = await currentUser();
  if (!user) return <NeedLogin next="/my" />;
  if (isStaff(user)) redirect("/admin");
  const [enr, all, done, term, every, waits] = await Promise.all([
    activeEnrollments(user.id),
    allCourses(),
    completed(user.id),
    currentTerm(),
    coursesWithHidden(),
    pendingGroups(user.id),
  ]);
  const mine = await Promise.all(
    every
      .filter((c) => enr.some((e) => e.courseId === c.id))
      .map(async (c) => ({
        c,
        e: enr.find((e) => e.courseId === c.id)!,
        t: await publicTree(c),
        exam: await nextExam(c.id),
      }))
      .map(async (p) => {
        const m = await p;
        return { ...m, pace: m.exam && (await paceOf(m.exam.planId, m.exam.day, m.t, done)) };
      }),
  );
  const others = all.filter(
      (c) => !mine.some((m) => m.c.id === c.id) && !waits.some((g) => g.courseId === c.id),
    ),
    ids = mine.map((m) => m.c.id);
  const [[last], favs, ann, [mk], [nt], [qs]] = await Promise.all([
    db
      .select({
        id: items.id,
        title: items.title,
        courseId: items.courseId,
        type: items.type,
        pos: progress.positionSec,
      })
      .from(progress)
      .innerJoin(items, eq(items.id, progress.itemId))
      .where(
        and(
          eq(progress.userId, user.id),
          eq(items.status, "published"),
          not(itemOff()),
          ids.length ? or(inArray(items.courseId, ids), eq(items.isFree, true)) : undefined,
        ),
      )
      .orderBy(desc(progress.openedAt))
      .limit(1),
    db
      .select({ id: favorites.itemId })
      .from(favorites)
      .where(eq(favorites.userId, user.id))
      .orderBy(desc(favorites.createdAt)),
    db
      .select()
      .from(announcements)
      .where(
        or(isNull(announcements.courseId), ids.length ? inArray(announcements.courseId, ids) : undefined),
      )
      .orderBy(desc(announcements.createdAt))
      .limit(3),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(mistakes)
      .innerJoin(questions, eq(questions.id, mistakes.questionId))
      .innerJoin(items, eq(items.id, questions.itemId))
      .where(
        and(
          eq(mistakes.userId, user.id),
          isNull(mistakes.resolvedAt),
          isNull(questions.deletedAt),
          ne(items.status, "draft"),
          not(itemOff()),
        ),
      ),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(notes)
      .where(eq(notes.userId, user.id)),
    db
      .select({
        n: sql<number>`count(*)::int`,
        wait: sql<number>`count(*) filter (where ${lessonQuestions.status} = 'new')::int`,
      })
      .from(lessonQuestions)
      .where(eq(lessonQuestions.userId, user.id)),
  ]);
  const soon = new Set(
    (await Promise.all(others.map(async (c) => [c.id, readiness(await publicTree(c)).soon] as const)))
      .filter((x) => x[1])
      .map((x) => x[0]),
  );
  const flat = new Map(mine.flatMap((m) => m.t.items.map((i) => [i.id, i])));
  const favItems = favs.map((f) => flat.get(f.id)).filter((x) => !!x),
    lastCourse = last ? await courseById(last.courseId) : null;
  const v = { own: true, student: true, staff: false, done };
  const fresh = !mine.length && !waits.length;
  const more = others.length > 0 && (
    <div>
      <h2>{mine.length ? "مواد ثانية" : "المواد"}</h2>
      <div className="grid g2">
        {others.map((c) => (
          <div className="card row" key={c.id} style={{ borderStyle: "dashed" }}>
            <div style={{ flex: 1 }}>
              <b>
                {fresh ? (
                  <Link href={`/courses/${c.slug}`} style={{ color: "var(--ink)" }}>
                    <Bd>{c.name}</Bd>
                  </Link>
                ) : (
                  <Bd>{c.name}</Bd>
                )}
              </b>
              <div className="sm mut">{c.nameAr}</div>
            </div>
            {soon.has(c.id) ? (
              <NotifyMe courseId={c.id} course={c.name} contact={user.phone ?? user.email ?? ""} cls="btn" />
            ) : (
              <Link className="btn soft" href={`/checkout/${c.slug}`}>
                اشترك
              </Link>
            )}
          </div>
        ))}
      </div>
    </div>
  );
  return (
    <>
      <PageTop art="play" title={<>أهلًا {user.name ?? ""}</>} sub={term?.name} />
      <section className="band">
        <div className="wrap stackg">
          {mine
            .filter((m) => daysUntil(m.e.expiresOn) <= 7)
            .map((m) => {
              const n = daysUntil(m.e.expiresOn);
              return (
                <div className="alert warn" key={m.c.id} role="alert">
                  <Ic n="clock" />
                  <span>
                    <b>{n === 0 ? "اليوم آخر يوم" : `باقي ${days(n)}`}</b> على انتهاء صلاحية{" "}
                    <Bd>{m.c.name}</Bd>.
                  </span>
                </div>
              );
            })}
          {waits.map((g) => (
            <GroupWait key={g.code} g={g} />
          ))}
          {fresh && (
            <>
              <Empty>ما اشتركت في أي مادة للحين. افتح المادة وشوف دروسها المجانية قبل ما تشترك.</Empty>
              {more}
            </>
          )}
          <SavedLink />
          {last && (
            <Link
              className="card"
              href={`/lesson/${last.id}`}
              style={{
                display: "flex",
                gap: 16,
                alignItems: "center",
                background: "var(--pri)",
                color: "var(--on)",
                border: 0,
                padding: 22,
              }}
            >
              <span
                style={{
                  width: 58,
                  height: 58,
                  borderRadius: "50%",
                  background: "rgba(255,255,255,.28)",
                  display: "grid",
                  placeItems: "center",
                  flex: "none",
                }}
              >
                <Ic n="play" />
              </span>
              <span style={{ flex: 1 }}>
                <b style={{ fontSize: 20, display: "block" }}>أكمل من حيث وقفت</b>
                <span style={{ display: "block" }}>
                  <Bd>{lastCourse?.name}</Bd> · <Bd>{splitTitle(last.title).title}</Bd>
                </span>
                {last.type === "video" && last.pos > 0 && (
                  <span>
                    عند <bdi dir="ltr">{clock(last.pos)}</bdi>
                  </span>
                )}
              </span>
              <Ic n="next" />
            </Link>
          )}
          {mine.length > 0 && (
            <div>
              <h2>{mine.length > 1 ? "موادي" : "مادتي"}</h2>
              <div className="grid g2">
                {mine.map((m) => {
                  const p = percent(m.t.items, done);
                  return (
                    <Link
                      className="card row"
                      key={m.c.id}
                      href={`/courses/${m.c.slug}`}
                      style={{ color: "var(--ink)" }}
                    >
                      <Ring p={p} />
                      <div style={{ flex: 1 }}>
                        <b style={{ fontSize: 18 }}>
                          <Bd>{m.c.name}</Bd>
                        </b>
                        <div className="sm mut">
                          {p === 100 ? "خلصت المادة كاملة" : p ? "كمّل من وين ما وقفت" : "ابدأ أول درس"}
                        </div>
                        <div className="xs mut">صلاحيتك حتى {fdate(m.e.expiresOn)}</div>
                      </div>
                      <Ic n="next" />
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
          {mine.map((m) => m.exam && <Countdown key={m.c.id} e={m.exam} course={m.c.name} pace={m.pace} />)}
          <div className="grid g3 tools">
            {(
              [
                [
                  "/mistakes",
                  "repeat",
                  "t-quiz",
                  "أخطائي",
                  mk.n ? `${questionsN(mk.n)} للمراجعة` : "ما عندك أخطاء مفتوحة",
                ],
                [
                  "/questions",
                  "chat",
                  "t-exam",
                  "أسئلتي",
                  !qs.n
                    ? "اسأل من صفحة أي درس"
                    : qs.wait
                      ? `${questionsN(qs.wait)} بدون جواب للحين`
                      : "كلها انجاوبت",
                ],
                [
                  "/notes",
                  "note",
                  "t-text",
                  "ملاحظاتي",
                  nt.n
                    ? count(nt.n, "ملاحظة واحدة", "ملاحظتان", "ملاحظات", "ملاحظة")
                    : "ما عندك ملاحظات للحين",
                ],
              ] as const
            ).map(([h, i, t, l, d]) => (
              <Link className="card row" key={h} href={h} style={{ color: "var(--ink)" }}>
                <span className={`tic ${t}`} style={{ width: 46, height: 46 }}>
                  <Ic n={i} />
                </span>
                <div style={{ flex: 1 }}>
                  <b>{l}</b>
                  <div className="sm mut">{d}</div>
                </div>
                <Ic n="next" />
              </Link>
            ))}
          </div>
          <div className="grid g2" style={{ alignItems: "start" }}>
            <div className="card">
              <div className="row">
                <h2 className="h3" style={{ margin: 0 }}>
                  آخر الإعلانات
                </h2>
                <span className="sp" />
                <Link className="btn" href="/announcements">
                  الكل
                </Link>
              </div>
              {ann.map((a) => (
                <div className="uline" key={a.id}>
                  <div>
                    <b className="sm">
                      {a.pinned && <Ic n="pin" />} <Bd>{a.title}</Bd>
                    </b>
                    <div className="xs mut">{fdate(a.createdAt)}</div>
                  </div>
                </div>
              ))}
              {!ann.length && <p className="mut sm">ما فيه إعلانات للحين.</p>}
            </div>
            <div className="card">
              <h2 className="h3">المفضلة</h2>
              {favItems.length ? (
                <div style={{ marginInline: -16 }}>
                  {favItems.map((i) => (
                    <ItemRow key={i.id} full i={i} v={v} />
                  ))}
                </div>
              ) : (
                <p className="mut sm">اضغط «المفضلة» في أي درس ويطلع لك هنا.</p>
              )}
            </div>
          </div>
          {!fresh && more}
        </div>
      </section>
    </>
  );
}
