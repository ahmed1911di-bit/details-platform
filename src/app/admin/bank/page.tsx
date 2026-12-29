import Link from "next/link";
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import {
  BankExams,
  BankLook,
  BankPick,
  BankPicked,
  BankTools,
  BankList,
  type Row,
} from "@/components/admin/bank";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Filters } from "@/components/course-client";
import { TabLinks } from "@/components/tabs";
import { Bar, Bd, Empty, Ic } from "@/components/ui";
import { bankStats, db, items, questions, quizzes, pastExams } from "@/db";
import { chapterNames, examsOf, examSize, sortChs } from "@/lib/bank";
import { coursesWithHidden } from "@/lib/content";
import { questionsN, results } from "@/lib/fmt";
import { javaOn } from "@/lib/jgrade";
import { DIFF_KEYS, DIFFS, kindOf, LEVEL_KEYS, LEVELS, QKIND, QKINDS } from "@/lib/labels";
import { library } from "@/lib/library";
import { contentOf } from "@/lib/question";

export const metadata = { title: "بنك الأسئلة" };
const PER = 25;
type SP = Record<string, string | undefined>;
export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  if (!(await guard("bank"))) return <Denied />;
  const [f, cs] = await Promise.all([searchParams, coursesWithHidden()]),
    c = cs.find((x) => x.slug === f.course) ?? cs.find((x) => x.slug === "java-2") ?? cs[0];
  if (!c) return <Empty>ما فيه مواد للحين.</Empty>;
  const link = (o: SP) =>
    `/admin/bank?${new URLSearchParams(Object.entries({ course: c.slug, ...o }).filter((x): x is [string, string] => !!x[1]))}`;
  // هذا الاختيار بس هو المطبّق الحين؟
  const picked = (o: SP) =>
      JSON.stringify(
        Object.entries(o)
          .filter(([k, x]) => x && !["course", "v", "page"].includes(k))
          .sort(),
      ),
    only = (o: SP) => picked(o) === picked(f);
  const base = and(eq(questions.courseId, c.id), isNull(questions.deletedAt)),
    kind = QKINDS.find((k) => k === f.kind),
    level = LEVEL_KEYS.find((k) => k === f.level),
    diff = DIFF_KEYS.find((k) => k === f.diff),
    word = f.q?.trim().slice(0, 100),
    page = Math.max(1, Math.min(999, Number(f.page) || 1));
  const where: (SQL | undefined)[] = [
    base,
    f.ch === "none"
      ? isNull(questions.chapter)
      : f.ch && /^\d{1,2}$/.test(f.ch)
        ? eq(questions.chapter, +f.ch)
        : undefined,
    kind === "tf" || kind === "scn"
      ? eq(questions.look, kind)
      : kind === "mcq"
        ? and(eq(questions.type, "mcq"), eq(questions.look, ""))
        : kind
          ? eq(questions.type, kind)
          : undefined,
    level ? eq(questions.level, level) : undefined,
    diff ? eq(questions.diff, diff) : undefined,
    f.src ? sql`${questions.sources} ? ${f.src}` : undefined,
    f.show === "off"
      ? eq(questions.live, false)
      : f.show === "final"
        ? eq(questions.inFinal, true)
        : f.show === "pic"
          ? sql`${questions.x} ? 'img'`
          : f.show === "noex"
            ? eq(questions.explanation, "")
            : f.show === "nohint"
              ? eq(questions.hint, "")
              : undefined,
    word
      ? or(ilike(questions.prompt, `%${like(word)}%`), ilike(questions.code, `%${like(word)}%`))
      : undefined,
  ];
  const picking = f.quiz || f.exam;
  const [names, exams, sum, srcs, quiz, qzs] = await Promise.all([
    chapterNames(c.id),
    examsOf(c.id, true),
    db
      .select({
        ch: questions.chapter,
        n: sql<number>`count(*)::int`,
        off: sql<number>`count(*) filter (where not live)::int`,
        noex: sql<number>`count(*) filter (where explanation = '')::int`,
        nohint: sql<number>`count(*) filter (where hint = '')::int`,
        easy: sql<number>`count(*) filter (where diff = 'easy')::int`,
        mid: sql<number>`count(*) filter (where diff = 'mid')::int`,
        hard: sql<number>`count(*) filter (where diff = 'hard')::int`,
      })
      .from(questions)
      .where(base)
      .groupBy(questions.chapter),
    db.execute<{ s: string }>(
      sql`select distinct jsonb_array_elements_text(sources) as s from questions where course_id = ${c.id} and deleted_at is null order by 1`,
    ),
    f.quiz && /^[0-9a-f-]{36}$/.test(f.quiz)
      ? db
          .select({ id: items.id, title: items.title })
          .from(items)
          .where(and(eq(items.id, f.quiz), eq(items.courseId, c.id)))
      : [],
    db
      .select({ id: items.id, title: items.title })
      .from(quizzes)
      .innerJoin(items, eq(items.id, quizzes.itemId))
      .where(eq(items.courseId, c.id))
      .orderBy(desc(items.createdAt)),
  ]);
  const tot = (k: "n" | "off" | "noex" | "nohint" | "easy" | "mid" | "hard") =>
      sum.reduce((n, x) => n + x[k], 0),
    all = tot("n"),
    chapters = [...new Set([...names.keys(), ...sum.flatMap((x) => (x.ch === null ? [] : [x.ch]))])]
      .sort((a, b) => a - b)
      .map((n) => ({ n, t: names.get(n) ?? "" })),
    ex = exams.find((e) => e.id === f.exam),
    sec = Math.max(0, Math.min((ex?.secs.length ?? 1) - 1, Number(f.sec) || 0)),
    target = quiz[0]
      ? { kind: "quiz" as const, id: quiz[0].id, title: quiz[0].title, back: `/admin/quizzes/${quiz[0].id}` }
      : ex
        ? {
            kind: "exam" as const,
            id: ex.id,
            sec,
            title: `${ex.title}، ${ex.secs[sec]?.t ?? ""}`,
            back: `/admin/bank/exam/${ex.id}`,
          }
        : null;
  const tab = (f.v === "exams" || f.v === "look") && !picking ? f.v : "q";
  const under =
    tab === "exams"
      ? await db
          .select({ id: items.id, title: items.title, bank: sql<string>`${pastExams.bankExamId}` })
          .from(pastExams)
          .innerJoin(items, eq(items.id, pastExams.itemId))
          .where(and(eq(items.courseId, c.id), sql`${pastExams.bankExamId} is not null`))
      : [];
  const head = (
    <>
      <Title
        t="بنك الأسئلة"
        sub="أسئلة كل مادة في مكان واحد. الطالب يتدرب عليها من «بنك الاختبارات»، وتستخدمها أنت في الكويزات والاختبارات التجريبية."
      >
        <Link className="btn" href={`/exams/${c.slug}`} target="_blank">
          <Ic n="eye" /> شوفه كطالب
        </Link>
      </Title>
      <TabLinks
        list={cs.map((x) => ({ href: `/admin/bank?course=${x.slug}`, label: x.name, on: x.id === c.id }))}
      />
      {!picking && (
        <TabLinks
          cls="fchips"
          label="القسم"
          list={[
            {
              href: link({}),
              label: (
                <>
                  الأسئلة <b>{all}</b>
                </>
              ),
              on: tab === "q",
            },
            {
              href: link({ v: "exams" }),
              label: (
                <>
                  الاختبارات الكاملة <b>{exams.length}</b>
                </>
              ),
              on: tab === "exams",
            },
            { href: link({ v: "look" }), label: "صفحة الطالب", on: tab === "look" },
          ]}
        />
      )}
    </>
  );
  if (tab === "look")
    return (
      <>
        {head}
        <BankLook
          key={JSON.stringify([c.id, c.bankCtl, c.bankFree])}
          courseId={c.id}
          slug={c.slug}
          chapters={sortChs(
            chapters.map((x) => x.n),
            c,
          ).map((n) => {
            const s = sum.find((x) => x.ch === n);
            return { n, t: names.get(n) ?? "", q: s?.n ?? 0, off: s?.off ?? 0 };
          })}
          ctl={{
            hide: c.bankCtl.hide ?? [],
            names: c.bankCtl.names ?? {},
            off: c.bankCtl.off ?? [],
            note: c.bankCtl.note ?? "",
          }}
          free={c.bankFree}
        />
      </>
    );
  if (tab === "exams")
    return (
      <>
        {head}
        <BankExams
          courseId={c.id}
          list={exams.map((e) => ({
            id: e.id,
            title: e.title,
            kind: e.kind,
            examKind: e.examKind,
            on: under.find((x) => x.bank === e.id) ?? null,
            live: e.live,
            isFree: e.isFree,
            minutes: e.minutes,
            ...examSize(e),
          }))}
        />
      </>
    );
  const stat = db
    .select({
      id: bankStats.questionId,
      n: sql<number>`sum(${bankStats.seen})::int`.as("n"),
      p: sql<number>`sum(${bankStats.sum}) / nullif(sum(${bankStats.seen}), 0)`.as("p"),
    })
    .from(bankStats)
    .groupBy(bankStats.questionId)
    .as("st");
  const [rows, every, lib, lessons, kinds, wrong] = await Promise.all([
    db
      .select({
        q: questions,
        n: stat.n,
        p: stat.p,
        used: sql<number>`(select count(*)::int from questions k where k.bank_id = ${questions.id} and k.deleted_at is null)`,
        exams: sql<number>`(select count(*)::int from bank_exams e where e.course_id = ${c.id} and e.secs::text like '%' || ${questions.id}::text || '%')`,
      })
      .from(questions)
      .leftJoin(stat, eq(stat.id, questions.id))
      .where(and(...where))
      .orderBy(
        ...(f.sort === "hard"
          ? [sql`case when ${stat.n} >= 3 then ${stat.p} end asc nulls last`]
          : f.sort === "new"
            ? [desc(questions.createdAt)]
            : []),
        sql`${questions.chapter} asc nulls last`,
        asc(questions.position),
        sql`coalesce((${questions.x}->>'gi')::int, 1)`,
      )
      .limit(PER)
      .offset((page - 1) * PER),
    db
      .select({ id: questions.id, grp: sql<string | null>`${questions.x}->>'grp'` })
      .from(questions)
      .where(and(...where))
      .orderBy(asc(questions.position), asc(questions.createdAt)),
    library(),
    db
      .select({ id: items.id, title: items.title })
      .from(items)
      .where(and(eq(items.courseId, c.id), inArray(items.type, ["video", "text"])))
      .orderBy(asc(items.title)),
    db
      .select({ type: questions.type, look: questions.look, n: sql<number>`count(*)::int` })
      .from(questions)
      .where(base)
      .groupBy(questions.type, questions.look),
    // أغلب الطلاب يغلطون فيها: انحلت 3 مرات على الأقل والصح أقل من النص
    db.execute<{ n: number }>(sql`select count(*)::int as n from (
      select s.question_id from bank_stats s join questions q on q.id = s.question_id
      where q.course_id = ${c.id} and q.deleted_at is null
      group by 1 having sum(s.seen) >= 3 and sum(s.sum) / sum(s.seen) < 0.5) x`),
  ]);
  const byKind = QKINDS.map((k) => ({
      k,
      n: kinds.filter((x) => kindOf(x) === k).reduce((a, x) => a + x.n, 0),
    })).filter((x) => x.n),
    todo = (
      [
        [wrong[0]?.n ?? 0, "سؤال أغلب الطلاب يغلطون فيه", { sort: "hard" }],
        [tot("noex"), "بدون توضيح", { show: "noex" }],
        [tot("nohint"), "بدون تلميح", { show: "nohint" }],
        [tot("off"), "مخفي عن الطلاب", { show: "off" }],
        [sum.find((x) => x.ch === null)?.n ?? 0, "بدون تشابتر", { ch: "none" }],
      ] as [number, string, SP][]
    ).filter(([k]) => k);
  const now = todo.find((x) => only(x[2])),
    k1 = byKind.find((x) => only({ kind: x.k })),
    d1 = DIFF_KEYS.find((k) => only({ diff: k })),
    what = now ? now[1] : k1 ? QKIND[k1.k] : d1 ? `الصعوبة: ${DIFFS[d1].label}` : "",
    shownNow = what && `المعروض تحت: ${what} (${every.length})`;
  const n = every.length,
    // الترتيب له معنى إذا كان يشوف التشابتر كامل بترتيبه. والسؤال اللي له أجزاء ينعد واحد
    plain = !!f.ch && ![kind, level, diff, word, f.src, f.show, f.sort].some(Boolean) && !picking;
  const spots = [...new Set(every.map((x) => x.grp ?? x.id))],
    place = Object.fromEntries(every.map((x) => [x.id, spots.indexOf(x.grp ?? x.id) + 1]));
  const keep = { quiz: f.quiz, exam: f.exam, sec: f.sec },
    pages = Math.ceil(n / PER),
    list: Row[] = rows.map(({ q, n, p, used, exams }) => ({
      ...contentOf(q),
      id: q.id,
      points: 1,
      chapter: q.chapter,
      level: q.level,
      diff: q.diff,
      sources: q.sources,
      inFinal: q.inFinal,
      live: q.live,
      stat: n ? { n, p: Math.round((p ?? 0) * 100) } : null,
      used,
      exams,
    }));
  return (
    <>
      {head}
      {!picking && all > 0 && (
        <details className="card fold1">
          <summary>
            <Ic n="chart" />
            <b>وش في البنك، ووش يحتاج منك</b>
            <span className="chev">
              <Ic n="chev" />
            </span>
          </summary>
          <div className="bkov">
            {todo.length > 0 && (
              <div>
                <h3>يحتاج منك</h3>
                {todo.map(([k, t, to]) => (
                  <BankPick key={t} cls="ivr" href={link(to)} off={link({})} on={only(to)}>
                    <span>{t}</span>
                    <b>{k}</b>
                  </BankPick>
                ))}
              </div>
            )}
            <div>
              <h3>أنواع الأسئلة</h3>
              {byKind.map((x) => (
                <BankPick
                  key={x.k}
                  cls="bkb"
                  href={link({ kind: x.k })}
                  off={link({})}
                  on={only({ kind: x.k })}
                >
                  <span>{QKIND[x.k]}</span>
                  <b>{x.n}</b>
                  <Bar p={Math.round((x.n / Math.max(...byKind.map((y) => y.n))) * 100)} />
                </BankPick>
              ))}
            </div>
            <div>
              <h3>الصعوبة</h3>
              {DIFF_KEYS.map((k) => (
                <BankPick key={k} cls="bkb" href={link({ diff: k })} off={link({})} on={only({ diff: k })}>
                  <span>{DIFFS[k].label}</span>
                  <b>{tot(k)}</b>
                  <Bar p={Math.round((tot(k) / all) * 100)} />
                </BankPick>
              ))}
            </div>
          </div>
          <BankPicked text={shownNow} />
        </details>
      )}
      <BankTools
        key={`t${c.id}`}
        q={word ?? ""}
        courseId={c.id}
        chapters={chapters}
        sources={[...srcs].map((s) => s.s)}
        lessons={lessons}
        assets={lib.filter((a) => a.kind === "pdf").map(({ createdAt: _a, error: _e, ...a }) => a)}
        java={javaOn()}
        ch={f.ch && f.ch !== "none" ? +f.ch : null}
        picking={!!target}
      />
      {chapters.length > 0 && (
        <TabLinks
          cls="fchips"
          label="التشابتر"
          list={[
            { href: link({ ...f, ch: "", page: "" }), label: <>كل التشابترز</>, on: !f.ch },
            ...chapters.map((x) => ({
              href: link({ ...f, ch: String(x.n), page: "" }),
              label: (
                <>
                  <bdi dir="ltr">CH {x.n}</bdi> <b>{sum.find((s) => s.ch === x.n)?.n ?? 0}</b>
                </>
              ),
              on: f.ch === String(x.n),
            })),
          ]}
        />
      )}
      <details className="bkfil" open={[kind, level, diff, f.src, f.show, f.sort].some(Boolean)}>
        <summary>
          <Ic n="list" /> فلترة الأسئلة
          <span className="chev">
            <Ic n="chev" />
          </span>
        </summary>
        <Filters
          key={c.id}
          defs={[
            { key: "course", label: "", value: c.slug, options: [] },
            { key: "quiz", label: "", value: keep.quiz ?? "", options: [] },
            { key: "exam", label: "", value: keep.exam ?? "", options: [] },
            { key: "sec", label: "", value: keep.sec ?? "", options: [] },
            { key: "q", label: "", value: word ?? "", options: [] },
            {
              key: "ch",
              label: "التشابتر",
              value: f.ch ?? "",
              options: [
                ...chapters.map(
                  (x) =>
                    [String(x.n), `Chapter ${x.n} (${sum.find((s) => s.ch === x.n)?.n ?? 0})`] as [
                      string,
                      string,
                    ],
                ),
                ["none", `بدون تشابتر (${sum.find((s) => s.ch === null)?.n ?? 0})`],
              ],
            },
            {
              key: "kind",
              label: "النوع",
              value: kind ?? "",
              options: QKINDS.map((k) => [k, QKIND[k]]),
            },
            {
              key: "level",
              label: "الأهمية",
              value: level ?? "",
              options: LEVEL_KEYS.map((k) => [k, LEVELS[k].label]),
            },
            {
              key: "diff",
              label: "الصعوبة",
              value: diff ?? "",
              options: DIFF_KEYS.map((k) => [k, DIFFS[k].label]),
            },
            { key: "src", label: "المصدر", value: f.src ?? "", options: [...srcs].map((s) => [s.s, s.s]) },
            {
              key: "show",
              label: "اعرض",
              value: f.show ?? "",
              options: [
                ["final", "أسئلة الفاينل"],
                ["pic", "فيها صور"],
                ["off", "المخفية"],
                ["noex", "بدون توضيح"],
                ["nohint", "بدون تلميح"],
              ],
            },
            {
              key: "sort",
              label: "الترتيب",
              value: f.sort ?? "",
              all: "حسب التشابتر",
              options: [
                ["hard", "الأصعب على الطلاب"],
                ["new", "الأحدث إضافة"],
              ],
            },
          ]}
        />
      </details>
      <p id="bkrows" className="mut" style={{ margin: 0, scrollMarginTop: 100 }} aria-live="polite">
        {n ? questionsN(n) : results(0)}
      </p>
      <BankList
        key={JSON.stringify(f)}
        rows={list}
        every={every.slice(0, 1000).map((x) => x.id)}
        order={plain ? { at: place, of: spots.length } : null}
        courseId={c.id}
        chapters={chapters}
        sources={[...srcs].map((s) => s.s)}
        lessons={lessons}
        assets={lib.filter((a) => a.kind === "pdf").map(({ createdAt: _a, error: _e, ...a }) => a)}
        java={javaOn()}
        target={target}
        quizzes={qzs}
        exams={exams.map((e) => ({ id: e.id, title: e.title, secs: e.secs.map((s) => s.t) }))}
      />
      {!n && (
        <Empty>
          {all ? (
            "ما فيه أسئلة تطابق الفلاتر."
          ) : (
            <>
              بنك <Bd>{c.name}</Bd> فاضي. أضف أول سؤال من فوق، أو ارفع أسئلتك من Excel.
            </>
          )}
        </Empty>
      )}
      {pages > 1 && (
        <nav className="row" style={{ justifyContent: "center" }} aria-label="الصفحات">
          {page > 1 && (
            <Link className="btn" href={link({ ...f, page: String(page - 1) })}>
              <Ic n="prev" /> السابق
            </Link>
          )}
          <span className="mut">
            {page} من {pages}
          </span>
          {page < pages && (
            <Link className="btn" href={link({ ...f, page: String(page + 1) })}>
              التالي <Ic n="next" />
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
const like = (s: string) => s.replace(/[\\%_]/g, "\\$&");
