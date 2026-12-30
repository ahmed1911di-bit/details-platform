import { FreeEnd } from "@/components/free-end";
import { LockedLesson } from "@/components/locked";
import { priceNow } from "@/lib/price";
import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, isNull, not } from "drizzle-orm";
import { Cheer } from "@/components/cheer";
import { bankList, examsOf, examSize } from "@/lib/bank";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { CodeBlock, CodeView } from "@/components/code";
import { SectionBody } from "@/components/course";
import {
  HereButton,
  IndexToggle,
  LessonBar,
  LessonNear,
  Stage,
  LessonActions,
  NotesBox,
  SurveyForm,
} from "@/components/lesson";
import { AskBox, LessonFaq } from "@/components/ask";
import { coverOf } from "@/components/cover";
import { QuizPanel } from "@/components/quiz-panel";
import { BackLink } from "@/components/nav";
import { HtmlView } from "@/components/html";
import { SaveVideo } from "@/components/offline";
import { FileButton, PdfView } from "@/components/pdf";
import { Player, Stamps } from "@/components/player";
import { Prose } from "@/components/prose";
import { MockExam } from "@/components/mock";
import { BadgeChip, Bar, Bd, Ic, TYPE_LABEL, TypeIcon } from "@/components/ui";
import {
  db,
  favorites,
  items,
  lessonQuestions,
  notes,
  planTicks,
  progress,
  surveyQuestions,
  surveyResponses,
  itemOff,
} from "@/db";
import { currentUser } from "@/lib/auth";
import {
  accessTo,
  courseById,
  getItem,
  lessonExtras,
  percent,
  planById,
  publicTree,
  readiness,
  loadTree,
  viewer,
} from "@/lib/content";
import { bytes, duration, questionsN } from "@/lib/fmt";
import { DRILL, shortTitle } from "@/lib/labels";
import { vkey } from "@/lib/offline-key";
import { can } from "@/lib/perms";
import { getSettings } from "@/lib/settings";
import { planPhases, unitsOf } from "@/lib/plan-view";

type P = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ t?: string; v?: string; r?: string; plan?: string }>;
};
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const i = await getItem((await params).id);
  if (!i || i.status === "draft") return { robots: { index: false } };
  const free = i.isFree;
  return {
    title: i.title,
    robots: free ? undefined : { index: false },
    alternates: { canonical: `/lesson/${i.id}` },
  };
}

export default async function Lesson({ params, searchParams }: P) {
  const [{ id }, sp, user] = await Promise.all([params, searchParams, currentUser()]);
  const i = await getItem(id);
  if (!i) notFound();
  const access = await accessTo(user, i);
  if (access === "hidden") notFound();
  const c = (await courseById(i.courseId))!;
  const v = await viewer(c.id),
    drafts = can(user, "content"),
    student = user?.role === "student";
  const [t, x] = await Promise.all([
    // معاينة كطالب لدرس مخفي أو قسمه مخفي: نحتاج القائمة كاملة، لأن قسمه مو موجود في قائمة الطالب
    drafts || (user?.preview && (i.off || i.status === "draft"))
      ? loadTree(c, { drafts: true })
      : publicTree(c),
    lessonExtras(i),
  ]);
  const sec = t.sections.find((s) => s.id === i.sectionId)!,
    folder = sec.folders.find((f) => f.id === i.folderId);
  const flat = t.items.filter((k) => !k.soon || drafts),
    at = flat.findIndex((k) => k.id === i.id),
    prev = flat[at - 1],
    next = at < 0 ? undefined : flat[at + 1];
  if (access !== "open")
    return (
      <LockedLesson
        i={i}
        c={c}
        t={t}
        v={v}
        sec={sec}
        soon={access === "soon"}
        contact={user?.phone ?? user?.email ?? ""}
      />
    );
  const [prog, fav, myNotes, survey, sent, videoOfCode, jar, faqs, { site, offline }] = await Promise.all([
    student
      ? db
          .select()
          .from(progress)
          .where(and(eq(progress.userId, user!.id), eq(progress.itemId, id)))
      : [],
    student
      ? db
          .select()
          .from(favorites)
          .where(and(eq(favorites.userId, user!.id), eq(favorites.itemId, id)))
      : [],
    student && i.type === "video"
      ? db
          .select({ id: notes.id, sec: notes.sec, text: notes.text })
          .from(notes)
          .where(and(eq(notes.userId, user!.id), eq(notes.itemId, id)))
          .orderBy(asc(notes.sec))
      : [],
    i.type === "survey"
      ? db
          .select()
          .from(surveyQuestions)
          .where(and(eq(surveyQuestions.courseId, c.id), isNull(surveyQuestions.deletedAt)))
          .orderBy(asc(surveyQuestions.position))
      : [],
    student && i.type === "survey"
      ? db
          .select()
          .from(surveyResponses)
          .where(and(eq(surveyResponses.courseId, c.id), eq(surveyResponses.userId, user!.id)))
      : [],
    i.type === "code"
      ? db
          .select({ id: items.id, title: items.title })
          .from(items)
          .where(and(eq(items.solutionItemId, id), eq(items.status, "published"), not(itemOff())))
          .limit(1)
      : [],
    cookies(),
    db
      .select({
        id: lessonQuestions.id,
        sec: lessonQuestions.sec,
        body: lessonQuestions.body,
        answer: lessonQuestions.answer,
      })
      .from(lessonQuestions)
      .where(and(eq(lessonQuestions.itemId, id), eq(lessonQuestions.status, "published")))
      .orderBy(asc(lessonQuestions.sec), asc(lessonQuestions.createdAt)),
    getSettings(),
  ]);
  const plan = sp.plan ? await planById(sp.plan).then((x) => (x?.p.courseId === c.id ? x : null)) : null;
  const by = user ? [user.name, user.phone ?? user.email].filter(Boolean).join(" - ") : "ديتيلز";
  const hideIdx = jar.get("idx")?.value === "off";
  const done = !!prog[0]?.completedAt,
    from = Number(sp.t);
  const start = Number.isInteger(from) && from >= 0 && sp.t ? from : (prog[0]?.positionSec ?? 0);
  const vid = x.vids.find((k) => k.id === sp.v) ?? x.vids[0];
  const media =
    i.type === "video" ? (
      x.asset ? (
        <Player
          key={`${i.id}@${sp.t ?? ""}`}
          source={{ itemId: id }}
          title={shortTitle(i.title)}
          stamps={x.stamps}
          start={start}
          exact={!!sp.t}
          track={student ? id : undefined}
          duration={x.asset.durationSec}
        />
      ) : (
        <div className="card empty">ما انرفع الفيديو للحين.</div>
      )
    ) : i.type === "exam" && vid ? (
      <Player
        key={vid.id}
        source={{ itemId: id, mediaId: vid.mediaId }}
        title={`${i.title} — ${vid.title}`}
        duration={vid.durationSec}
      />
    ) : i.type === "pdf" ? (
      i.mediaId ? (
        <PdfView itemId={id} mediaId={i.mediaId} title={i.title} />
      ) : (
        <div className="card empty">ما انرفع الملف للحين.</div>
      )
    ) : i.type === "html" ? (
      i.mediaId ? (
        <HtmlView
          key={i.mediaId}
          itemId={id}
          mediaId={i.mediaId}
          title={i.title}
          download={i.allowDownload}
        />
      ) : (
        <div className="card empty">ما انرفع الملف للحين.</div>
      )
    ) : i.type === "code" ? (
      <CodeView files={x.code} groups={i.codeGroups} by={by} download={i.allowDownload} />
    ) : i.type === "text" ? (
      <div className="card">
        <Prose>{i.body}</Prose>
        {i.code && <CodeBlock code={i.code} />}
      </div>
    ) : i.type === "quiz" ? (
      <QuizPanel id={id} user={user} r={sp.r} />
    ) : i.type === "survey" ? (
      sent[0] ? (
        <div className="card" style={{ textAlign: "center", padding: 30 }}>
          <Ic n="check" c="donec" />
          <h2>شكرًا لك!</h2>
          <p className="mut">وصلتنا إجاباتك، وبتساعدنا نحسّن المادة.</p>
        </div>
      ) : student && v.own ? (
        <SurveyForm itemId={id} qs={survey} />
      ) : (
        <div className="card">
          <p className="mut">يظهر للمشتركين في المادة.</p>
          <ol>
            {survey.map((q) => (
              <li key={q.id}>
                <Bd>{q.prompt}</Bd>
              </li>
            ))}
          </ol>
        </div>
      )
    ) : null;
  const p = percent(t.items, v.done),
    sol = i.type === "video" && i.solutionItemId ? await getItem(i.solutionItemId) : null;
  const index = (
    <>
      <div className="imap-h">
        <div className="row">
          <b style={{ flex: 1 }}>
            <Bd>{c.name}</Bd>: كل المحتوى
          </b>
          {v.student && <span className="xs mut">{p}%</span>}
        </div>
        {v.student && (
          <div style={{ marginTop: 8 }}>
            <Bar p={p} />
          </div>
        )}
        <HereButton>
          <Bd>{sec.title.split("|")[0].trim()}</Bd>
          {folder && <> › {folder.path}</>}
        </HereButton>
      </div>
      {t.sections
        .filter((s) => s.items.length)
        .map((s) => {
          const cur = s.id === sec.id,
            y = percent(s.items, v.done);
          return (
            <details key={s.id} className={`isec ${cur ? "cur" : ""}`} open={cur}>
              <summary className="isech">
                <span style={{ flex: 1 }}>
                  <b>
                    <Bd>{s.title}</Bd>
                  </b>
                </span>
                {v.student && s.kind === "chapter" && <span className="xs mut">{y}%</span>}
                {v.student && y === 100 && <Ic n="check" c="donec" />}
                <span className="chev">
                  <Ic n="chev" />
                </span>
              </summary>
              <div className="isecb">
                <SectionBody s={s} v={v} cur={id} />
              </div>
            </details>
          );
        })}
    </>
  );
  // تهنئة آخر درس في التشابتر
  const chaps = t.sections.filter((s) => s.kind === "chapter" && s.items.length > 0),
    part = (s: (typeof chaps)[number]) => s.items.some((k) => k.soon),
    whole = (s: (typeof chaps)[number]) =>
      s.items.every((k) => !k.live || k.type === "survey" || k.id === id || v.done.has(k.id)),
    after = chaps.slice(chaps.findIndex((s) => s.id === sec.id) + 1).find((s) => s.items.some((k) => k.live)),
    first = after?.items.find((k) => k.live),
    asks =
      student && sec.kind === "chapter" && sec.number !== null
        ? (await bankList(c.id)).some((q) => q.chapter === sec.number)
        : false;
  const mine = sec.items.filter((k) => !k.soon || drafts);
  const near = (k?: { id: string; title: string }, q = "") =>
    k && { href: `/lesson/${k.id}${q}`, title: shortTitle(k.title) };
  // جاي من الخطة: «السابق» و«التالي» يمشون على ترتيبها، فما يحتاج يرجع لها بعد كل درس
  const phases = plan
      ? (
          await planPhases(plan, t, {
            slug: c.slug,
            staff: v.staff,
            done: v.done,
            ticks: new Set(
              student
                ? (
                    await db
                      .select({ step: planTicks.step })
                      .from(planTicks)
                      .where(and(eq(planTicks.userId, user!.id), eq(planTicks.planId, plan.p.id)))
                  ).map((k) => k.step)
                : [],
            ),
          })
        ).phases
      : [],
    units = unitsOf(phases),
    // خطوته في الخطة: «شرح التشابتر الأول كامل»
    allSteps = phases.flatMap((p) => p.steps),
    inStep = allSteps.find((k) => k.items.some((y) => y.id === id)),
    ways = units.flatMap((k) => (k.item?.open ? [k.item] : [])),
    spot = ways.findIndex((k) => k.id === id),
    inPlan = plan && spot >= 0 ? plan.p : null,
    pq = inPlan ? `?plan=${inPlan.id}` : "",
    pn = inPlan
      ? { prev: near(ways[spot - 1], pq), next: near(ways[spot + 1], pq) }
      : { prev: near(prev), next: near(next) };
  const head = (
    <div>
      <div className="row">
        <span className="chip">
          {x.exam?.minutes ? "اختبار تجريبي" : flat[at]?.drill ? DRILL : TYPE_LABEL[i.type]}
        </span>
        <BadgeChip b={i.badge} />
        {!!x.asset?.durationSec && (
          <span className="chip">
            <Ic n="clock" /> {duration(x.asset.durationSec)}
          </span>
        )}
        {i.isFree && !v.own && <span className="chip ok">مجاني</span>}
        {i.status === "draft" && <span className="chip warn">مسودة</span>}
      </div>
      <h1 style={{ fontSize: "clamp(22px,3.4vw,30px)", margin: "10px 0 0" }}>
        <Bd>{shortTitle(i.title)}</Bd>
      </h1>
      {i.note && (
        <div className="alert info sm" style={{ marginTop: 10 }}>
          <Ic n="note" />
          <span style={{ whiteSpace: "pre-wrap" }}>
            <Bd>{i.note}</Bd>
          </span>
        </div>
      )}
    </div>
  );
  // الحل التفاعلي لنفس الاختبار، إذا مربوط ومنشور
  const solve = x.exam?.bankExamId
    ? (await examsOf(c.id)).find((k) => k.id === x.exam!.bankExamId && k.secs.some((s) => s.qs.length))
    : undefined;
  const frees = t.items.filter((k) => k.isFree && k.live);
  const mock = i.type === "exam" ? (x.exam?.minutes ?? null) : null,
    isVid = i.type === "video" || (i.type === "exam" && !mock);
  const solution = (
    <>
      {mock && media}
      {x.vids.length > 0 && (
        <div>
          <h2 className="h3">فيديوهات الحل</h2>
          <div className="stamps">
            {x.vids.map((k) => (
              <Link
                key={k.id}
                scroll={false}
                className={`btn ${k.id === vid?.id ? "soft" : ""}`}
                href={`/lesson/${id}?v=${k.id}`}
              >
                <Bd>{k.title}</Bd>
                {k.durationSec > 0 && ` · ${duration(k.durationSec)}`}
              </Link>
            ))}
          </div>
        </div>
      )}
      {x.exam?.answersMediaId && (
        <FileButton itemId={id} mediaId={x.exam.answersMediaId} label="نموذج الإجابة" sub="PDF" open />
      )}
    </>
  );
  return (
    <section className={`band lcol cc${coverOf(c)}`}>
      <div className="wrap">
        <div className="ltop">
          <div className="lback">
            {plan && (
              <BackLink cls="btn s" href={`/plan/${plan.p.id}`}>
                <Ic n="prev" /> رجوع للخطة
              </BackLink>
            )}
            <nav className="crumbs" aria-label="مسار التنقل">
              <BackLink cls="cback" href={`/courses/${c.slug}?open=${sec.id}`}>
                {!plan && <Ic n="prev" />}
                <Bd>{c.name}</Bd>
              </BackLink>
              <span>›</span>
              <span>
                <Bd>{sec.title}</Bd>
              </span>
              {folder && (
                <>
                  <span>›</span>
                  <span>
                    <Bd>{folder.path}</Bd>
                  </span>
                </>
              )}
            </nav>
          </div>
          <IndexToggle off={hideIdx} />
        </div>
        <div className="lsn" data-idx={hideIdx ? "off" : "on"}>
          <Stage id={id}>
            {isVid ? (
              <>
                {media}
                {head}
              </>
            ) : (
              <>
                {head}
                {!mock && media}
              </>
            )}
            <div className="lact">
              {student ? (
                <LessonActions
                  key={id}
                  itemId={id}
                  done={done || !!sent[0]}
                  fav={!!fav[0]}
                  canDone={i.type !== "quiz" && i.type !== "survey"}
                  course={c.name}
                  plan={
                    inPlan
                      ? {
                          title: inPlan.title,
                          href: `/plan/${inPlan.id}`,
                          step: inStep?.title ?? "",
                          last: !!inStep && inStep.items.every((k) => k.id === id || k.done),
                          count: [
                            allSteps.filter((s) =>
                              s.items.length ? s.items.every((k) => k.id === id || k.done) : s.done,
                            ).length,
                            allSteps.length,
                          ],
                          next: pn.next,
                        }
                      : undefined
                  }
                />
              ) : null}
              {user && offline.on && i.type === "video" && x.asset?.status === "ready" && (
                <SaveVideo key={`s${id}`} id={id} />
              )}
              {user && offline.on && i.type === "exam" && !mock && vid && vid.durationSec > 0 && (
                <SaveVideo key={`s${vid.id}`} id={vkey(id, vid.mediaId)} />
              )}
            </div>
            {!v.own && !v.staff && i.isFree && (
              <FreeEnd
                itemId={id}
                course={c.name}
                slug={c.slug}
                price={readiness(t).soon ? null : priceNow(c)}
                next={near(frees[frees.findIndex((k) => k.id === id) + 1])}
                guest={!user}
              />
            )}
            {student && sec.kind === "chapter" && (
              <Cheer
                key={`c${id}`}
                itemId={id}
                sectionId={sec.id}
                title={sec.title.split("|")[0].trim()}
                last={!v.done.has(id) && whole(sec)}
                more={part(sec)}
                chapters={{ done: chaps.filter((s) => !part(s) && whole(s)).length, all: chaps.length }}
                bank={asks ? `/exams/${c.slug}/start?ch=${sec.number}` : undefined}
                next={
                  first && after && { href: `/lesson/${first.id}`, title: after.title.split("|")[0].trim() }
                }
              />
            )}
            <LessonNear {...pn} />
            {i.type === "exam" && x.exam?.questionsMediaId && (
              <FileButton itemId={id} mediaId={x.exam.questionsMediaId} label="ورقة الأسئلة" sub="PDF" open />
            )}
            {i.type === "exam" &&
              x.exam &&
              !x.vids.length &&
              !x.exam.questionsMediaId &&
              !x.exam.answersMediaId &&
              !solve && <div className="card empty">ما انرفعت ملفات الاختبار للحين.</div>}
            {solve && (
              <Link
                className="file"
                href={`/exams/${c.slug}/start?exam=${solve.id}`}
                style={{ color: "var(--ink)" }}
              >
                <TypeIcon t="quiz" />
                <span style={{ flex: 1 }}>
                  حل تفاعلي
                  <span className="xs mut" style={{ display: "block" }}>
                    {questionsN(examSize(solve).n)}، ويطلع لك التصحيح والتوضيح على طول
                  </span>
                </span>
                <Ic n="next" />
              </Link>
            )}
            {i.type === "exam" &&
              x.exam &&
              (mock ? (
                <MockExam id={id} minutes={mock}>
                  {solution}
                </MockExam>
              ) : (
                solution
              ))}
            {x.stamps.length > 0 && (
              <div>
                <h2 className="h3">الفواصل الزمنية</h2>
                <Stamps list={x.stamps} files={x.code.flatMap((f) => f.exercises)} />
              </div>
            )}
            {i.type === "video" && x.code.length > 0 && (
              <div>
                <h2 className="h3">
                  <Ic n="code" /> ملفات الحل
                </h2>
                <CodeView
                  files={x.code}
                  groups={sol?.codeGroups}
                  by={by}
                  download={sol?.allowDownload ?? false}
                />
              </div>
            )}
            {i.type === "video" && (i.body || i.code) && (
              <div className="card">
                {i.body && <Prose>{i.body}</Prose>}
                {i.code && <CodeBlock code={i.code} />}
              </div>
            )}
            <LessonFaq list={faqs} />
            {student && i.type !== "survey" && (
              <AskBox
                key={`a${id}`}
                itemId={id}
                course={c.name}
                section={sec.title}
                lesson={i.title}
                video={i.type === "video"}
                whatsapp={site.askWhatsapp || site.whatsapp}
              />
            )}
            {student && i.type === "video" && <NotesBox key={id} itemId={id} initial={myNotes} />}
            {videoOfCode[0] && (
              <Link className="file" href={`/lesson/${videoOfCode[0].id}`} style={{ color: "var(--ink)" }}>
                <span className="tic t-video">
                  <Ic n="video" />
                </span>
                <span style={{ flex: 1 }}>
                  شاهد فيديو الحل
                  <span className="xs mut" style={{ display: "block" }}>
                    <Bd>{videoOfCode[0].title}</Bd>
                  </span>
                </span>
                <Ic n="next" />
              </Link>
            )}
            {i.type === "pdf" && i.mediaId && (
              <FileButton
                itemId={id}
                mediaId={i.mediaId}
                label={x.asset?.name ?? i.title}
                sub={x.asset ? bytes(x.asset.size) : "PDF"}
                open
                shown
              />
            )}
            {x.files.length > 0 && (
              <div>
                <h2 className="h3">الملفات المرفقة</h2>
                <div className="grid" style={{ gap: 8 }}>
                  {x.files.map((f) => (
                    <FileButton
                      key={f.id}
                      itemId={id}
                      mediaId={f.mediaId}
                      label={f.label}
                      sub={bytes(f.size)}
                      open
                    />
                  ))}
                </div>
              </div>
            )}
          </Stage>
          <aside className="idx card" aria-label="فهرس المادة">
            {index}
          </aside>
        </div>
      </div>
      <LessonBar
        {...pn}
        tone={`cc${coverOf(c)}`}
        where={
          <>
            <Bd>{sec.title.split("|")[0].trim()}</Bd>، {Math.max(1, mine.findIndex((k) => k.id === id) + 1)}{" "}
            من {Math.max(1, mine.length)}
          </>
        }
      >
        {index}
      </LessonBar>
    </section>
  );
}
