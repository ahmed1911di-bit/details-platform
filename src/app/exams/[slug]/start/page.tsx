import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BankSetup } from "@/components/bank";
import { BackLink } from "@/components/nav";
import { PageTop } from "@/components/pagetop";
import { Bd, Ic, Lock, NeedLogin } from "@/components/ui";
import {
  bankList,
  chapterNames,
  examsOf,
  examSize,
  gate,
  lessonsAt,
  MINUTES,
  openRun,
  opens,
  poolOf,
  sortChs,
} from "@/lib/bank";
import { courseBySlug, viewer } from "@/lib/content";

export const metadata: Metadata = { title: "بنك الاختبارات", robots: { index: false } };
type P = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> };
export default async function Start({ params, searchParams }: P) {
  const c = await courseBySlug((await params).slug);
  if (!c) notFound();
  const [v, q] = await Promise.all([viewer(c.id), searchParams]);
  if (c.hidden && !v.own) notFound();
  const base = `/exams/${c.slug}`,
    me = v.user,
    here = `${base}/start?${new URLSearchParams(Object.entries(q).filter((x): x is [string, string] => !!x[1]))}`;
  const [g, all, names, exams, run] = await Promise.all([
    gate(me, c),
    bankList(c.id),
    chapterNames(c.id, c.bankCtl.names),
    q.exam ? examsOf(c.id, v.staff || !!me?.preview) : [],
    me ? openRun(me.id, c.id) : null,
  ]);
  const ch = q.ch && /^\d{1,2}$/.test(q.ch) ? +q.ch : undefined,
    e = q.exam ? exams.find((x) => x.id === q.exam) : undefined,
    mode = e ? "exam" : ch !== undefined ? "ch" : "scn";
  if (q.exam && !e) notFound();
  // «اصنع اختبارك» صار تبويب داخل البنك
  if (mode === "scn" && q.mode !== "scn") redirect(`${base}?t=mix`);
  const chs = sortChs([...new Set(all.flatMap((x) => (x.chapter === null ? [] : [x.chapter])))], c);
  if (mode === "scn" && c.bankCtl.off?.includes("scn")) redirect(base);
  if (ch !== undefined && !chs.includes(ch)) notFound();
  const course = await lessonsAt(c, ch);
  const locked = e
    ? !g.own && !e.isFree
    : ch !== undefined
      ? !opens(g, ch)
      : !g.own && !chs.some((n) => g.free.has(n));
  if (locked)
    return (
      <Lock title="هذا الجزء للمشتركين">
        <p className="mut">
          {e ? <Bd>{e.title}</Bd> : ch !== undefined ? <bdi dir="ltr">Chapter {ch}</bdi> : "الاختبار"} يفتح لك
          مع الاشتراك في <Bd>{c.name}</Bd>، ومعه كل الشروحات.
        </p>
        <div className="row" style={{ justifyContent: "center" }}>
          <Link className="btn pri big" href={course.href}>
            شوف المادة
          </Link>
          <Link className="btn big" href={base}>
            رجوع للبنك
          </Link>
        </div>
      </Lock>
    );
  if (!me) return <NeedLogin next={here} />;
  const open = run && {
      title: run.title,
      answered: Object.keys(run.ans).length > 0 || Object.keys(run.marks).length > 0,
    },
    size = e && examSize(e),
    name = ch !== undefined ? names.get(ch) : "";
  return (
    <>
      <PageTop
        art={e ? "doc" : mode === "scn" ? "chat" : "check"}
        title={
          e ? <Bd>{e.title}</Bd> : ch !== undefined ? <bdi dir="ltr">Chapter {ch}</bdi> : "أسئلة السيناريو"
        }
        sub={
          e ? (
            e.kind === "past" ? (
              "نفس أسئلة الاختبار ودرجاته، محوّلة عشان تحلها هنا."
            ) : (
              "أسئلة على أفكار الاختبارات السابقة، بنفس التقسيم والدرجات."
            )
          ) : name ? (
            <Bd>{name}</Bd>
          ) : (
            "مواقف قصيرة، وتختار وش اللي يصير."
          )
        }
      >
        <div className="bkto">
          <BackLink cls="btn s" href={e ? `${base}?t=${e.kind}` : base}>
            <Ic n="exam" /> بنك الاختبارات
          </BackLink>
          <BackLink cls="btn s" href={course.href}>
            <Ic n="play" /> <Bd>{course.label}</Bd>
          </BackLink>
        </div>
      </PageTop>
      <section className="band">
        <div className="wrap bk" style={{ maxWidth: 820 }}>
          {run && open?.answered && (
            <Link className="card bkres1" style={{ marginBottom: 22 }} href={`${base}/run/${run.id}`}>
              <span>
                <b>كمّل من وين وقفت</b>
                <small>
                  <Bd>{run.title}</Bd>، السؤال {Math.min(run.at + 1, run.qs.length)} من {run.qs.length}
                </small>
              </span>
              <span className="btn pri">كمّل</span>
            </Link>
          )}
          {e && (
            <div className="card" style={{ marginBottom: 22 }}>
              <span className="chip pri">{size!.marks} درجة</span>
              <div className="bkbars" style={{ marginTop: 12 }}>
                {e.secs.map((s, k) => (
                  <div className="row sm" key={k}>
                    <span className="sp">
                      <Bd>{s.t}</Bd>
                    </span>
                    <bdi className="mut">{Math.round(s.qs.reduce((n, x) => n + x[1], 0) * 100) / 100}</bdi>
                  </div>
                ))}
              </div>
            </div>
          )}
          {e ? (
            <BankSetup
              mode="exam"
              examId={e.id}
              n={size!.n}
              suggest={e.minutes}
              courseId={c.id}
              slug={c.slug}
              open={open}
            />
          ) : (
            <BankSetup
              key={ch ?? mode}
              mode={mode as "ch" | "scn"}
              ch={ch}
              from={q.from === "top" || q.from === "final" ? q.from : undefined}
              n={q.n && /^[1-9]\d?$/.test(q.n) ? +q.n : undefined}
              pool={poolOf(all, g)}
              minutes={MINUTES}
              chapters={chs
                .filter((n) => ch === undefined || n === ch)
                .filter((n) => mode !== "scn" || all.some((x) => x.chapter === n && x.kind === "scn"))
                .map((n) => ({ n, title: names.get(n) ?? "", locked: !opens(g, n) }))}
              courseId={c.id}
              slug={c.slug}
              open={open}
            />
          )}
        </div>
      </section>
    </>
  );
}
