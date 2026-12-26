import { BackLink } from "@/components/nav";
import { PageTop } from "@/components/pagetop";
import type { Metadata } from "next";
import { FileButton } from "@/components/pdf";
import Link from "next/link";
import { notFound } from "next/navigation";
import { canOpen } from "@/components/course";
import { Filters } from "@/components/course-client";
import { BadgeChip, Bd, CourseTabs, Empty, Ic, TypeIcon } from "@/components/ui";
import { BankHome, TABS } from "@/components/bank-home";
import { bankList, examsOf } from "@/lib/bank";
import { courseBySlug, coursesFor, examCards, publicTree, viewer } from "@/lib/content";
import { EXAM_KINDS } from "@/lib/labels";
import { duration, fdateS, results } from "@/lib/fmt";

type P = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> };
/** ترتيب الفصول من الأحدث، سواء انكتبت السنة هجري أو ميلادي */
const termRank = (t: string) => {
  const y = +(/\d{4}/.exec(t)?.[0] ?? 0);
  return (
    (y && y < 1600 ? y + 578 : y) * 10 +
    (t.includes("الثالث") ? 3 : t.includes("الثاني") ? 2 : t.includes("الأول") ? 1 : 0)
  );
};
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const c = await courseBySlug((await params).slug);
  return c
    ? {
        title: `بنك اختبارات ${c.name}`,
        description: `اختبارات ${c.name} السابقة مع نماذج الإجابة وفيديوهات الحل، بفلاتر حسب النوع والفصل.`,
        alternates: { canonical: `/exams/${c.slug}` },
      }
    : {};
}
export default async function Exams({ params, searchParams }: P) {
  const c = await courseBySlug((await params).slug);
  if (!c) notFound();
  const v = await viewer(c.id);
  if (c.hidden && !v.own) notFound();
  const [f, t, cards, tabs, bank, full] = await Promise.all([
    searchParams,
    publicTree(c),
    examCards(c.id),
    coursesFor(v.user),
    bankList(c.id),
    examsOf(c.id),
  ]);
  const hasBank = bank.some((q) => q.chapter !== null) || full.length > 0,
    old = !!(f.kind || f.term || f.doctor || f.ch), // رابط قديم بفلاتر الاختبارات السابقة
    tab = !hasBank || old ? "past" : TABS.some(([k]) => k === f.t) ? f.t! : "ch";
  const all = t.items
    .filter((i) => i.type === "exam")
    .map((i) => ({ i, e: cards.find((x) => x.itemId === i.id)! }))
    .filter((x) => x.e);
  const uniq = (l: string[]) => [...new Set(l.filter(Boolean))].map((x) => [x, x] as [string, string]);
  // الاختبارات موحدة على كل الشعب، فالدكتور للكويزات بس
  const quiz = f.kind === "Quiz",
    docs = quiz ? uniq(all.filter((x) => x.e.kind === "Quiz").map((x) => x.e.doctor)) : [],
    doctor = docs.some(([d]) => d === f.doctor) ? f.doctor! : "";
  const list = all
    .filter(
      ({ e }) =>
        (!f.kind || e.kind === f.kind) &&
        (!f.term || e.term === f.term) &&
        (!doctor || e.doctor === doctor) &&
        (!f.ch || e.chapters.includes(+f.ch)),
    )
    .sort((a, b) => +a.i.soon - +b.i.soon || +!canOpen(a.i, v) - +!canOpen(b.i, v)); // المتوفر أول، ثم المقفل، ثم اللي ما نزل
  const chs = t.sections
    .filter((s) => s.kind === "chapter")
    .map((s) => [String(s.number), `Chapter ${s.number}`] as [string, string]);
  return (
    <>
      <PageTop
        art="check"
        title="بنك الاختبارات"
        sub={
          hasBank
            ? "أسئلة الاختبارات السابقة لكل تشابتر، تحلها هنا ويطلع لك التصحيح والتوضيح على طول."
            : "كل اختبار سابق في بطاقة واحدة: ورقة الأسئلة، ونموذج الإجابة، وفيديوهات الحل."
        }
      >
        <div className="bkto">
          <BackLink cls="btn s" href={`/courses/${c.slug}`}>
            <Ic n="play" /> صفحة <Bd>{c.name}</Bd>
          </BackLink>
        </div>
      </PageTop>
      <section className="band">
        <div className="wrap stackg">
          <CourseTabs list={tabs} cur={c.slug} base="/exams" />
          {hasBank && <BankHome c={c} v={v} tab={tab} bank={bank} exams={full} />}
          {tab === "past" && all.length > 0 && hasBank && (
            <h2 style={{ fontSize: 20, margin: "6px 0 0" }}>أوراق الاختبارات وفيديوهات حلها</h2>
          )}
          {tab === "past" && (
            <>
              {all.length > 0 && (
                <Filters
                  defs={[
                    {
                      key: "kind",
                      label: "النوع",
                      value: f.kind ?? "",
                      options: uniq(EXAM_KINDS.filter((k) => all.some((x) => x.e.kind === k))),
                    },
                    {
                      key: "term",
                      label: "الفصل الدراسي",
                      value: f.term ?? "",
                      options: uniq(all.map((x) => x.e.term)).sort((a, b) => termRank(b[0]) - termRank(a[0])),
                    },
                    ...(docs.length
                      ? [{ key: "doctor", label: "الدكتور", value: doctor, options: docs }]
                      : []),
                    { key: "ch", label: "Chapter", value: f.ch ?? "", options: chs },
                  ]}
                />
              )}
              {all.length > 0 && (
                <p className="mut" style={{ margin: 0 }} aria-live="polite">
                  {results(list.length)}
                </p>
              )}
              <div className="grid g2">
                {list.map(({ i, e }) => {
                  const open = canOpen(i, v);
                  return (
                    <article
                      className="card"
                      key={i.id}
                      style={{ display: "grid", gap: 10, alignContent: "start" }}
                    >
                      <div className="row">
                        <TypeIcon t="exam" />
                        <div style={{ flex: 1 }}>
                          <b>
                            <Bd>{e.kind}</Bd>
                          </b>
                          <div className="xs mut">{e.term || <Bd>{i.title}</Bd>}</div>
                        </div>
                        <BadgeChip b={i.badge} />
                        {e.minutes && <span className="chip pri">تجريبي</span>}
                        {i.isFree && !i.soon && <span className="chip ok">مجاني</span>}
                        {i.soon ? (
                          <span className="chip warn">قريبًا{i.publishOn && ` · ${fdateS(i.publishOn)}`}</span>
                        ) : (
                          !open && (
                            <span className="chip">
                              <Ic n="lock" /> مقفل
                            </span>
                          )
                        )}
                      </div>
                      <div className="row">
                        {e.kind === "Quiz" && e.doctor && (
                          <span className="chip">
                            <Bd>{e.doctor}</Bd>
                          </span>
                        )}
                        {e.chapters.map((n) => (
                          <span className="chip" key={n}>
                            <Bd>{`Chapter ${n}`}</Bd>
                          </span>
                        ))}
                      </div>
                      {!i.soon && e.minutes ? (
                        <Link className={`btn ${open ? "pri" : ""}`} href={`/lesson/${i.id}`}>
                          {open ? `ابدأ الاختبار · ${e.minutes} دقيقة` : "للمشتركين"}
                        </Link>
                      ) : (
                        !i.soon && (
                          <div className="grid" style={{ gap: 8 }}>
                            {e.q && (
                              <FileButton
                                itemId={i.id}
                                mediaId={e.q}
                                label="ورقة الأسئلة"
                                sub="PDF"
                                open={open}
                              />
                            )}
                            {e.a && (
                              <FileButton
                                itemId={i.id}
                                mediaId={e.a}
                                label="نموذج الإجابة"
                                sub="PDF"
                                open={open}
                              />
                            )}
                            {i.videoCount > 0 && (
                              <Link className="file" href={`/lesson/${i.id}`} style={{ color: "var(--ink)" }}>
                                <TypeIcon t="video" />
                                <span style={{ flex: 1 }}>
                                  فيديوهات الحل
                                  <span className="xs mut" style={{ display: "block" }}>
                                    {i.videoCount} · {duration(i.durationSec)}
                                  </span>
                                </span>
                                <Ic n={open ? "next" : "lock"} c={open ? "" : "lockico"} />
                              </Link>
                            )}
                          </div>
                        )
                      )}
                    </article>
                  );
                })}
              </div>
              {!list.length && (all.length > 0 || !hasBank) && (
                <Empty>
                  {all.length ? "ما فيه اختبارات تطابق الفلاتر." : "ما نزلت اختبارات لهذه المادة للحين."}
                </Empty>
              )}
            </>
          )}
        </div>
      </section>
    </>
  );
}
