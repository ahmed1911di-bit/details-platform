import { BackLink } from "@/components/nav";
import { PageTop } from "@/components/pagetop";
import type { Metadata } from "next";
import { FileButton } from "@/components/pdf";
import Link from "next/link";
import { notFound } from "next/navigation";
import { KeepExams } from "@/components/parts";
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
  const docs = uniq(all.filter((x) => x.e.kind === "Quiz").map((x) => x.e.doctor)),
    doctor = docs.some(([d]) => d === f.doctor) ? f.doctor! : "";
  const list = all
    .filter(
      ({ e }) =>
        (!f.term || e.term === f.term) &&
        (!doctor || (e.kind === "Quiz" && e.doctor === doctor)) &&
        (!f.ch || e.chapters.includes(+f.ch)),
    )
    .sort((a, b) => +a.i.soon - +b.i.soon || +!canOpen(a.i, v) - +!canOpen(b.i, v)); // المتوفر أول، ثم المقفل، ثم اللي ما نزل
  // كل نوع في خانة مقفلة، وتنفتح لحالها إذا اختار فلتر
  const narrow = !!(f.term || doctor || f.ch),
    groups = [...new Set<string>([...EXAM_KINDS, ...list.map((x) => x.e.kind)])]
      .map((k) => ({ k, l: list.filter((x) => x.e.kind === k) }))
      .filter((g) => g.l.length);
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
            : "اضغط الاختبار وتطلع لك ورقة الأسئلة، ونموذج الإجابة، وفيديوهات الحل."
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
                    // يبقى في نفس التبويب إذا مسح الفلاتر
                    ...(hasBank ? [{ key: "t", label: "", value: "past", options: [] }] : []),
                    {
                      key: "term",
                      label: "الفصل الدراسي",
                      value: f.term ?? "",
                      options: uniq(all.map((x) => x.e.term)).sort((a, b) => termRank(b[0]) - termRank(a[0])),
                    },
                    ...(docs.length > 1
                      ? [{ key: "doctor", label: "دكتور الكويز", value: doctor, options: docs }]
                      : []),
                    { key: "ch", label: "Chapter", value: f.ch ?? "", options: chs },
                  ]}
                />
              )}
              {narrow && (
                <p className="mut" style={{ margin: 0 }} aria-live="polite">
                  {results(list.length)}
                </p>
              )}
              {list.length > 0 && (
                <div className="stackg" style={{ gap: 12 }} id="secs-ex">
                  {groups.map((g) => (
                    <details
                      className="card pexl pexg"
                      key={g.k}
                      id={`xg-${g.k.replace(/\W+/g, "-")}`}
                      open={narrow || g.k === f.kind || groups.length === 1}
                    >
                      <summary>
                        <TypeIcon t="exam" />
                        <b className="sp">
                          <Bd>{g.k}</Bd>
                        </b>
                        <span className="chip">{g.l.length}</span>
                        <span className="chev">
                          <Ic n="chev" />
                        </span>
                      </summary>
                      {g.l.map(({ i, e }) => {
                        const open = canOpen(i, v),
                          has = !!e.minutes || !!e.q || !!e.a || i.videoCount > 0,
                          sub = [
                            e.kind === "Quiz" && e.doctor,
                            e.chapters.length > 0 && `Chapter ${e.chapters.join(", ")}`,
                          ].filter((x): x is string => !!x);
                        const line = (
                          <>
                            <span className="sp">
                              <b>
                                <Bd>{e.term || i.title}</Bd>
                              </b>
                              <small>
                                {sub.map((x, k) => (
                                  <span key={k}>
                                    {k > 0 && "، "}
                                    <Bd>{x}</Bd>
                                  </span>
                                ))}
                              </small>
                            </span>
                            <BadgeChip b={i.badge} />
                            {e.minutes && <span className="chip pri">تجريبي</span>}
                            {i.isFree && !i.soon && !v.own && <span className="chip ok">مجاني</span>}
                            {i.soon ? (
                              <span className="chip warn">
                                قريبًا{i.publishOn && ` · ${fdateS(i.publishOn)}`}
                              </span>
                            ) : (
                              !open && <Ic n="lock" c="lockico" />
                            )}
                          </>
                        );
                        if (i.soon || !has)
                          return (
                            <div className="pex off" key={i.id}>
                              <div className="pexh">{line}</div>
                            </div>
                          );
                        return (
                          <details className="pex" key={i.id} id={`x-${i.id}`}>
                            <summary className="pexh">
                              {line}
                              <span className="chev">
                                <Ic n="chev" />
                              </span>
                            </summary>
                            <div className="pexb">
                              {e.minutes ? (
                                <Link className={`btn ${open ? "pri" : ""}`} href={`/lesson/${i.id}`}>
                                  {open ? `ابدأ الاختبار · ${e.minutes} دقيقة` : "للمشتركين"}
                                </Link>
                              ) : (
                                <>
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
                                    <Link
                                      className="file"
                                      href={`/lesson/${i.id}`}
                                      style={{ color: "var(--ink)" }}
                                    >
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
                                </>
                              )}
                            </div>
                          </details>
                        );
                      })}
                    </details>
                  ))}
                  <KeepExams />
                </div>
              )}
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
