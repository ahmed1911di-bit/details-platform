import Link from "next/link";
import { sql } from "drizzle-orm";
import { Denied, guard, Kpi, Title } from "@/components/admin/guard";
import { Filters } from "@/components/course-client";
import { Rich } from "@/components/quiz";
import { TabLinks } from "@/components/tabs";
import { Bar, Bd, Empty, Ic } from "@/components/ui";
import { db } from "@/db";
import { coursesWithHidden } from "@/lib/content";
import { ago, count, fdate, num, sar, today } from "@/lib/fmt";
import { inState, pct, salesSummary, SOURCE, STATES, studentRows } from "@/lib/reports";
import { salesRows } from "@/lib/sales";
export const metadata = { title: "التقارير" };
const TABS = [
  ["students", "الطلاب"],
  ["content", "المشاهدات"],
  ["quizzes", "الاختبارات"],
  ["sales", "المبيعات"],
] as const;
type SP = { t?: string; course?: string; state?: string; sort?: string };
const studs = (n: number) => count(n, "طالب واحد", "طالبان", "طلاب", "طالبًا"),
  hours = (s: number) => (s < 3600 ? `${Math.round(s / 60)} د` : `${Math.round(s / 360) / 10} س`);

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  if (!(await guard("reports"))) return <Denied />;
  const [sp, cs] = await Promise.all([searchParams, coursesWithHidden()]),
    t = TABS.find(([k]) => k === sp.t)?.[0] ?? "students",
    cid = cs.find((c) => c.id === sp.course)?.id;
  const link = (k: string) => `/admin/reports?${new URLSearchParams({ t: k, ...(cid && { course: cid }) })}`,
    course = {
      key: "course",
      label: "المادة",
      value: cid ?? "",
      options: cs.map((c) => [c.id, c.name] as [string, string]),
    },
    keep = { key: "t", label: "", value: t as string, options: [] as [string, string][] };
  return (
    <>
      <Title t="التقارير">
        {t === "students" && (
          <a className="btn pri" href={`/api/export/students${cid ? `?course=${cid}` : ""}`} download>
            <Ic n="dl" /> Excel للطلاب
          </a>
        )}
        {t === "sales" && (
          <a className="btn pri" href={`/api/export/sales${cid ? `?course=${cid}` : ""}`} download>
            <Ic n="dl" /> Excel للمبيعات
          </a>
        )}
      </Title>
      <TabLinks list={TABS.map(([k, l]) => ({ href: link(k), label: l, on: k === t }))} />
      {t === "students" ? (
        <Students sp={sp} cid={cid} defs={[keep, course]} />
      ) : t === "content" ? (
        <Watch cid={cid} defs={[keep, course]} />
      ) : t === "quizzes" ? (
        <Quizzes cid={cid} defs={[keep, course]} />
      ) : (
        <Sales cid={cid} defs={[keep, course]} />
      )}
    </>
  );
}
type D = { key: string; label: string; value: string; all?: string; options: [string, string][] }[];
async function Students({ sp, cid, defs }: { sp: SP; cid?: string; defs: D }) {
  const all = (await studentRows(cid)).filter((x) => x.live),
    n = (s: string) => all.filter((x) => inState(x, s)).length,
    avg = all.length ? Math.round(all.reduce((a, x) => a + pct(x), 0) / all.length) : 0;
  const l = all
    .filter((x) => !sp.state || inState(x, sp.state))
    .sort((a, b) =>
      sp.sort === "low"
        ? pct(a) - pct(b)
        : sp.sort === "high"
          ? pct(b) - pct(a)
          : sp.sort === "watch"
            ? b.secs - a.secs
            : 0,
    );
  return (
    <>
      <Filters
        defs={[
          ...defs,
          { key: "state", label: "الحالة", value: sp.state ?? "", options: Object.entries(STATES) },
          {
            key: "sort",
            label: "الترتيب",
            all: "آخر دخول",
            value: sp.sort ?? "",
            options: [
              ["high", "الأعلى إنجازًا"],
              ["low", "الأقل إنجازًا"],
              ["watch", "الأكثر مشاهدة"],
            ],
          },
        ]}
      />
      <div className="grid g4">
        <Kpi
          l="اشتراكات سارية"
          v={num(all.length)}
          s={`فردي ${n0(all, "single")}، مجموعات ${n0(all, "group")}`}
        />
        <Kpi l="نشطين آخر أسبوع" v={num(n("active"))} />
        <Kpi
          l="غايبين من أسبوعين"
          v={num(n("quiet"))}
          s={n("none") ? `${studs(n("none"))} ما خلّصوا ولا درس` : undefined}
        />
        <Kpi l="متوسط الإنجاز" v={`${avg}%`} />
      </div>
      {l.length ? (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <table className="stack">
            <thead>
              <tr>
                <th>الطالب</th>
                <th>المادة</th>
                <th>الاشتراك</th>
                <th>الإنجاز</th>
                <th className="num">المشاهدة</th>
                <th className="num">الاختبارات</th>
                <th>آخر دخول</th>
              </tr>
            </thead>
            <tbody>
              {l.slice(0, 100).map((x) => (
                <tr key={x.id + x.course_id}>
                  <td data-l="الطالب">
                    <Link href={`/admin/students/${x.id}`}>{x.name ?? x.phone ?? x.email ?? "بدون اسم"}</Link>
                  </td>
                  <td data-l="المادة">
                    <Bd>{x.course}</Bd>
                  </td>
                  <td data-l="الاشتراك">
                    <span className={`chip ${x.source === "group" ? "pri" : ""}`}>{SOURCE[x.source]}</span>
                  </td>
                  <td data-l="الإنجاز">
                    <div style={{ minWidth: 110 }}>
                      <span className="xs">
                        {pct(x)}%{" "}
                        <span className="mut">
                          ({x.done} من {x.total})
                        </span>
                      </span>
                      <Bar p={pct(x)} />
                    </div>
                  </td>
                  <td className="num" data-l="المشاهدة">
                    {x.secs ? hours(x.secs) : "—"}
                  </td>
                  <td className="num" data-l="الاختبارات">
                    {x.quizzes ? (
                      <>
                        {x.quizzes}، متوسطه {x.avg ?? 0}%
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td data-l="آخر دخول" className="sm">
                    {x.seen ? ago(new Date(x.seen)) : "ما دخل"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {l.length > 100 && (
            <p className="mut sm" style={{ padding: 12 }}>
              نعرض أول 100 من {num(l.length)}. ملف Excel فيه الكل.
            </p>
          )}
        </div>
      ) : (
        <Empty>{all.length ? "ما فيه طلاب بهذي الحالة." : "ما فيه مشتركين للحين."}</Empty>
      )}
    </>
  );
}
const n0 = (l: { source: string }[], s: string) => l.filter((x) => x.source === s).length;

async function Watch({ cid, defs }: { cid?: string; defs: D }) {
  const w = cid ? sql`and i.course_id = ${cid}` : sql``;
  const [most, top, [avg], days] = await Promise.all([
    db.execute<{ id: string; title: string; course: string; viewers: number; secs: number; ratio: number }>(
      sql`select i.id, i.title, c.name as course, count(distinct d.user_id)::int as viewers, sum(d.s)::int as secs, coalesce(avg(least(1, d.s::float / nullif(m.duration_sec, 0))), 0) as ratio
        from items i
        join courses c on c.id = i.course_id
        join media_assets m on m.id = i.media_id
        join (select item_id, user_id, sum(seconds) as s
        from watch_days
        group by 1, 2) d on d.item_id = i.id
        where i.type = 'video' ${w}
        group by i.id, c.name
        order by viewers desc, secs desc
        limit 30`,
    ),
    db.execute<{
      exam: string;
      day: string;
      course: string;
      title: string;
      viewers: number;
      ratio: number;
    }>(sql`
      with w as (select e.id, e.name as exam, e.day::text as day, c.name as course, i.title, count(distinct d.user_id)::int as viewers, coalesce(avg(least(1, d.s::float / nullif(m.duration_sec, 0))), 0) as ratio
        from exam_dates e join courses c on c.id = e.course_id join items i on i.course_id = e.course_id and i.type = 'video' join media_assets m on m.id = i.media_id
        join lateral (select user_id, sum(seconds) as s from watch_days where item_id = i.id and day between e.day - 14 and e.day group by user_id) d on true
        where e.day <= ${today()}::date + 14 ${w} group by 1, 2, 3, 4, 5), r as (select *, row_number() over (partition by id order by viewers desc, ratio desc) as k from w)
      select exam, day, course, title, viewers, ratio from r where k <= 5 order by day desc, viewers desc limit 30`),
    db.execute<{ r: number | null; s: number }>(
      sql`select avg(least(1, s::float / nullif(d, 0))) as r, coalesce(sum(s), 0)::int as s
        from (select w.user_id, w.item_id, sum(w.seconds) as s, max(m.duration_sec) as d
        from watch_days w
        join items i on i.id = w.item_id
        join media_assets m on m.id = i.media_id
        where not i.is_free ${w}
        group by 1, 2) x`,
    ),
    db.execute<{ n: number }>(
      sql`select count(distinct w.user_id)::int as n from watch_days w join items i on i.id = w.item_id where w.day > ${today()}::date - 7 ${w}`,
    ),
  ]);
  const row = (
    x: { title: string; viewers: number; ratio: number },
    mx: number,
    k: React.Key,
    sub?: string,
  ) => (
    <div key={k} style={{ marginTop: 12 }}>
      <div className="row sm">
        <span style={{ flex: 1 }}>
          <Bd>{x.title}</Bd>
          {sub && (
            <span className="xs mut" style={{ display: "block" }}>
              <Bd>{sub}</Bd>
            </span>
          )}
        </span>
        <b>{studs(x.viewers)}</b>
      </div>
      <Bar p={Math.round((x.viewers / mx) * 100)} />
      <div className="xs mut">متوسط اللي شافوه منه {Math.round(x.ratio * 100)}%</div>
    </div>
  );
  const mx = Math.max(1, ...most.map((x) => x.viewers)),
    more = most.slice(5);
  return (
    <>
      <Filters defs={defs} />
      <div className="grid g3">
        <Kpi l="شاهدوا آخر أسبوع" v={studs(days[0].n)} />
        <Kpi l="مجموع المشاهدة" v={hours(avg.s)} s="للفيديوهات المدفوعة" />
        <Kpi
          l="متوسط نسبة المشاهدة"
          v={avg.r === null ? "—" : `${Math.round(avg.r * 100)}%`}
          s="كم يشوف الطالب من الفيديو"
        />
      </div>
      {most.length ? (
        <div className="card">
          <h2 style={{ fontSize: 18 }}>أكثر المقاطع مشاهدة</h2>
          {most.slice(0, 5).map((x) => row(x, mx, x.id, cid ? undefined : x.course))}
          {more.length > 0 && (
            <details className="more">
              <summary>عرض {more.length} بعدها</summary>
              {more.map((x) => row(x, mx, x.id, cid ? undefined : x.course))}
            </details>
          )}
        </div>
      ) : (
        <Empty>ما فيه مشاهدات مسجلة للحين.</Empty>
      )}
      {top.length > 0 && (
        <details className="card fold1">
          <summary>
            <Ic n="cal" />
            <b>أكثر المقاطع مشاهدة قبل كل اختبار</b>
            <span className="chev">
              <Ic n="chev" />
            </span>
          </summary>
          <p className="mut sm" style={{ margin: "12px 0 0" }}>
            خلال 14 يومًا قبل الموعد.
          </p>
          {[...Map.groupBy(top, (x) => `${x.exam} ${x.course}|${x.day}`)].map(([k, v]) => (
            <div key={k} style={{ marginTop: 18 }}>
              <h3 style={{ margin: 0 }}>
                <Bd>{k.split("|")[0]}</Bd> <span className="xs mut">{fdate(v[0].day)}</span>
              </h3>
              {v.map((x) => row(x, Math.max(...v.map((y) => y.viewers)), x.title))}
            </div>
          ))}
        </details>
      )}
      <div>
        <Link className="btn" href="/admin/replays">
          <Ic n="repeat" /> وين يرجعون الطلاب داخل الفيديو؟
        </Link>
      </div>
    </>
  );
}

async function Quizzes({ cid, defs }: { cid?: string; defs: D }) {
  const w = cid ? sql`and i.course_id = ${cid}` : sql``;
  const [l, hard] = await Promise.all([
    db.execute<{
      id: string;
      title: string;
      course: string;
      live: boolean;
      people: number;
      tries: number;
      avg: number | null;
    }>(
      sql`select i.id, i.title, c.name as course, z.interactive as live, case when z.interactive then (select count(*)
        from drills d
        join users u on u.id = d.user_id and u.role = 'student'
        where d.item_id = i.id and d.finished_at is not null) else count(distinct a.user_id) end::int as people, count(a.id)::int as tries, round(100.0 * sum(a.score) / nullif(sum(a.total), 0))::int as avg
        from quizzes z
        join items i on i.id = z.item_id
        join courses c on c.id = i.course_id
        left join (select a.*
        from attempts a
        join users u on u.id = a.user_id and u.role = 'student'
        where a.submitted_at is not null) a on a.item_id = i.id
        where i.status <> 'draft' ${w}
        group by i.id, c.name, z.interactive
        order by people desc, i.title
        limit 60`,
    ),
    db.execute<{ id: string; prompt: string; quiz: string; item: string; n: number; bad: number }>(
      sql`select q.id, q.prompt, i.title as quiz, i.id as item, count(*)::int as n, count(*) filter (where not a.correct)::int as bad
        from answers a
        join questions q on q.id = a.question_id and q.type not in ('code', 'essay') and q.deleted_at is null
        join attempts t on t.id = a.attempt_id
        join users u on u.id = t.user_id and u.role = 'student'
        join items i on i.id = q.item_id
        where t.submitted_at is not null ${w}
        group by q.id, i.title, i.id having count(*) >= 3 and count(*) filter (where not a.correct) > 0
        order by count(*) filter (where not a.correct)::float / count(*) desc, n desc
        limit 10`,
    ),
  ]);
  const used = l.filter((x) => x.people),
    idle = l.length - used.length;
  return (
    <>
      <Filters defs={defs} />
      {used.length ? (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <table className="stack">
            <thead>
              <tr>
                <th>الاختبار</th>
                <th>المادة</th>
                <th>النوع</th>
                <th className="num">حلّوه</th>
                <th className="num">المحاولات</th>
                <th className="num">متوسط الدرجات</th>
              </tr>
            </thead>
            <tbody>
              {used.map((x) => (
                <tr key={x.id}>
                  <td data-l="الاختبار">
                    <Link href={`/admin/quizzes/${x.id}`}>
                      <Bd>{x.title}</Bd>
                    </Link>
                  </td>
                  <td data-l="المادة">
                    <Bd>{x.course}</Bd>
                  </td>
                  <td data-l="النوع">{x.live ? "تدريب" : "اختبار"}</td>
                  <td className="num" data-l="حلّوه">
                    {studs(x.people)}
                  </td>
                  <td className="num" data-l="المحاولات">
                    {x.live ? "—" : x.tries}
                  </td>
                  <td className="num" data-l="متوسط الدرجات">
                    {x.live || x.avg === null ? "—" : `${x.avg}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>ما حل أحد اختبار للحين.</Empty>
      )}
      {idle > 0 && (
        <p className="sm mut" style={{ margin: 0 }}>
          وفيه {idle} ما حلّهم أحد للحين.
        </p>
      )}
      {hard.length > 0 && (
        <div className="card">
          <h2 style={{ fontSize: 18 }}>أكثر الأسئلة يغلطون فيها</h2>
          <p className="sm mut">يمكن تحتاج شرح زيادة، أو صياغتها مو واضحة.</p>
          {hard.map((x) => (
            <div className="uline" key={x.id}>
              <div style={{ flex: "1 1 220px" }}>
                <Link href={`/admin/quizzes/${x.item}`} className="ln2">
                  <Rich>{x.prompt}</Rich>
                </Link>
                <span className="xs mut">
                  <Bd>{x.quiz}</Bd>
                </span>
              </div>
              <span className="chip bad">غلط {Math.round((x.bad / x.n) * 100)}%</span>
              <span className="xs mut">من {count(x.n, "إجابة", "إجابتين", "إجابات", "إجابة")}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

async function Sales({ cid, defs }: { cid?: string; defs: D }) {
  const l = await salesRows({ course: cid }),
    s = salesSummary(l),
    paid = l.filter((x) => x.o.status === "paid"),
    key = (d: Date) =>
      new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit" }).format(
        d,
      );
  const now = key(new Date()),
    months = Array.from({ length: 12 }, (_, i) => {
      const [y, m] = now.split("-").map(Number),
        d = new Date(Date.UTC(y, m - 1 - (11 - i), 15));
      return {
        k: key(d),
        l: d.toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { month: "short", year: "2-digit" }),
      };
    }).map((m) => {
      const v = paid.filter((x) => key(x.o.paidAt!) === m.k);
      return { ...m, n: v.length, sum: v.reduce((a, x) => a + x.o.total, 0) };
    }),
    mx = Math.max(1, ...months.map((m) => m.sum)),
    share = s.n ? Math.round((s.group.n / s.n) * 100) : 0;
  return (
    <>
      <Filters defs={defs} />
      <div className="grid g3">
        <Kpi
          l="إجمالي المبيعات"
          v={sar(s.sum)}
          s={count(s.n, "اشتراك واحد", "اشتراكان", "اشتراكات", "اشتراكًا")}
        />
        <Kpi l="متوسط الاشتراك" v={s.n ? sar(Math.round(s.sum / s.n)) : "—"} />
        <Kpi l="نصيب المجموعات" v={`${share}%`} s="من عدد الاشتراكات" />
      </div>
      <div className="card">
        <h2 style={{ fontSize: 18 }}>آخر 12 شهر</h2>
        {s.n ? (
          <table className="stack">
            <thead>
              <tr>
                <th>الشهر</th>
                <th>المبيعات</th>
                <th className="num">الاشتراكات</th>
                <th className="num">المبلغ</th>
              </tr>
            </thead>
            <tbody>
              {[...months]
                .reverse()
                .filter((m, i) => m.n || i < 3)
                .map((m) => (
                  <tr key={m.k}>
                    <td data-l="الشهر">{m.l}</td>
                    <td data-l="المبيعات">
                      <Bar p={Math.round((m.sum / mx) * 100)} />
                    </td>
                    <td className="num" data-l="الاشتراكات">
                      {m.n}
                    </td>
                    <td className="num" data-l="المبلغ">
                      {sar(m.sum)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        ) : (
          <p className="mut" style={{ margin: 0 }}>
            ما فيه مبيعات للحين.
          </p>
        )}
      </div>
      {s.terms.length > 0 && (
        <div className="card">
          <h2 style={{ fontSize: 18 }}>حسب الفصل الدراسي</h2>
          {s.terms.map((x) => (
            <div className="uline" key={x.name}>
              <b style={{ flex: 1 }}>{x.name}</b>
              <span className="sm mut">
                فردي {x.single}، مجموعات {x.group}
              </span>
              <b>{sar(x.sum)}</b>
            </div>
          ))}
        </div>
      )}
      <div>
        <Link className="btn" href={`/admin/sales${cid ? `?course=${cid}` : ""}`}>
          <Ic n="list" /> الفواتير والتفاصيل
        </Link>
      </div>
    </>
  );
}
