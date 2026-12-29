import { BackLink } from "@/components/nav";
import { PageTop } from "@/components/pagetop";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ExamList, examName, type ExamRow } from "@/components/exam-list";
import { canOpen } from "@/components/course";
import { Filters } from "@/components/course-client";
import { Bd, CourseTabs, Empty, Ic } from "@/components/ui";
import { BankHome, TABS } from "@/components/bank-home";
import { bankList, examsOf, pastRuns } from "@/lib/bank";
import { courseBySlug, coursesFor, examCards, publicTree, viewer } from "@/lib/content";
import { EXAM_KINDS } from "@/lib/labels";
import { results } from "@/lib/fmt";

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
        description: `اختبارات ${c.name} السابقة والتجريبية مع حلها`,
        alternates: { canonical: `/exams/${c.slug}` },
      }
    : {};
}
export default async function Exams({ params, searchParams }: P) {
  const c = await courseBySlug((await params).slug);
  if (!c) notFound();
  const v = await viewer(c.id);
  if (c.hidden && !v.own) notFound();
  const [sp, t, cards, tabs, bank, full] = await Promise.all([
    searchParams,
    publicTree(c),
    examCards(c.id),
    coursesFor(v.user),
    bankList(c.id),
    examsOf(c.id),
  ]);
  const all = t.items
    .filter((i) => i.type === "exam")
    .map((i) => ({ i, e: cards.find((x) => x.itemId === i.id)! }))
    .filter((x) => x.e);
  const runs = v.user && full.length ? await pastRuns(v.user.id, c.id) : [],
    best = (id: string) => {
      const l = runs.filter((r) => r.key === `exam:${id}` && r.total);
      return l.length ? Math.max(...l.map((r) => r.score / r.total)) : undefined;
    },
    linked = new Set(all.map((x) => x.e.bank)),
    alone = full.filter((x) => !linked.has(x.id) && x.secs.some((s) => s.qs.length));
  const hasBank = bank.some((q) => q.chapter !== null) || full.length > 0,
    mocks = all.some((x) => x.e.minutes) || alone.some((x) => x.kind === "mock"),
    tabbed = hasBank || mocks,
    old = !sp.t && !!(sp.kind || sp.term || sp.doctor || sp.ch), // رابط قديم بفلاتر الاختبارات السابقة
    chapters = bank.some((q) => q.chapter !== null),
    off = new Set<string>(c.bankCtl.off ?? []),
    first = chapters ? "ch" : off.has("past") ? (mocks && !off.has("mock") ? "mock" : "bad") : "past",
    tab =
      !tabbed || (old && !off.has("past"))
        ? "past"
        : TABS.some(([k]) => k === sp.t && !off.has(k))
          ? sp.t!
          : first;
  /** قوائم الاختبارات الكاملة: السابقة أو التجريبية. الفلاتر تنطبق على التبويب المفتوح بس */
  const lists = (which: "past" | "mock") => {
    const f: Record<string, string | undefined> = which === tab ? sp : {},
      mock = which === "mock",
      here = all.filter((x) => !!x.e.minutes === mock);
    const uniq = (l: string[]) => [...new Set(l.filter(Boolean))].map((x) => [x, x] as [string, string]);
    // الاختبارات موحدة على كل الشعب، فالدكتور للكويزات بس
    const docs = uniq(here.filter((x) => x.e.kind === "Quiz").map((x) => x.e.doctor)),
      doctor = docs.some(([d]) => d === f.doctor) ? f.doctor! : "",
      narrow = !!(f.term || doctor || f.ch);
    const rows: ExamRow[] = [
      ...here
        .filter(
          ({ e }) =>
            (!f.term || e.term === f.term) &&
            (!doctor || (e.kind === "Quiz" && e.doctor === doctor)) &&
            (!f.ch || e.chapters.includes(+f.ch)),
        )
        .map(({ i, e }) => ({
          key: i.id,
          kind: e.kind,
          title: mock ? examName(i.title) : e.term || examName(i.title),
          sub: [
            e.kind === "Quiz" && e.doctor,
            e.chapters.length > 0 && `Chapter ${e.chapters.join(", ")}`,
          ].filter((x): x is string => !!x),
          i,
          e,
          x: full.find((x) => x.id === e.bank && x.secs.some((s) => s.qs.length)),
          best: e.bank ? best(e.bank) : undefined,
        })),
      // حل تفاعلي ما له حزمة: يطلع لحاله في خانة نوعه. وما له فصل ولا تشابتر نصفّيه فيها
      ...(narrow ? [] : alone)
        .filter((x) => (x.kind === "mock") === mock)
        .map((x) => ({ key: x.id, kind: x.examKind, title: x.title, sub: [], x, best: best(x.id) })),
    ];
    // المتوفر أول، ثم المقفل، ثم اللي ما نزل
    const rank = (r: ExamRow) =>
      (r.i && canOpen(r.i, v)) || (r.x && (v.own || r.x.isFree)) ? 0 : r.x || (r.i && !r.i.soon) ? 1 : 2;
    rows.sort((a, b) => rank(a) - rank(b));
    // كل نوع في خانة مقفلة، وتنفتح لحالها إذا اختار فلتر
    const groups = [...new Set<string>([...EXAM_KINDS, ...rows.map((x) => x.kind)])]
      .map((k) => ({ k, l: rows.filter((x) => x.kind === k) }))
      .filter((g) => g.l.length);
    const chs = t.sections
      .filter((s) => s.kind === "chapter" && here.some((x) => x.e.chapters.includes(s.number!)))
      .map((s) => [String(s.number), `Chapter ${s.number}`] as [string, string]);
    return (
      <>
        {(chs.length > 0 || docs.length > 1 || (!mock && here.length > 0)) && (
          <Filters
            defs={[
              // يبقى في نفس التبويب إذا مسح الفلاتر
              ...(tabbed ? [{ key: "t", label: "", value: which, options: [] }] : []),
              ...(mock
                ? []
                : [
                    {
                      key: "term",
                      label: "الفصل الدراسي",
                      value: f.term ?? "",
                      options: uniq(here.map((x) => x.e.term)).sort(
                        (a, b) => termRank(b[0]) - termRank(a[0]),
                      ),
                    },
                  ]),
              ...(docs.length > 1
                ? [{ key: "doctor", label: "دكتور الكويز", value: doctor, options: docs }]
                : []),
              ...(chs.length ? [{ key: "ch", label: "Chapter", value: f.ch ?? "", options: chs }] : []),
            ]}
          />
        )}
        {narrow && (
          <p className="mut" style={{ margin: 0 }} aria-live="polite">
            {results(rows.length)}
          </p>
        )}
        {rows.length > 0 ? (
          <ExamList
            key={which}
            groups={groups}
            v={v}
            slug={c.slug}
            tab={which}
            open={(k) => narrow || k === f.kind || groups.length === 1}
          />
        ) : (
          <Empty>
            {here.length ? "ما فيه اختبارات تطابق الفلاتر." : "ما نزلت اختبارات لهذه المادة للحين."}
          </Empty>
        )}
      </>
    );
  };
  return (
    <>
      <PageTop
        art="check"
        title="بنك الاختبارات"
        sub={
          hasBank
            ? "أسئلة الاختبارات السابقة لكل تشابتر، والاختبارات السابقة والتجريبية بأوراقها وحلولها."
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
          {tabbed && (
            <BankHome
              c={c}
              v={v}
              tab={tab}
              bank={bank}
              hasBank={hasBank}
              exams={{ past: lists("past"), mock: mocks && lists("mock") }}
            />
          )}
          {!tabbed && lists("past")}
        </div>
      </section>
    </>
  );
}
