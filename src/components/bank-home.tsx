import Link from "next/link";
import {
  chapterNames,
  examSize,
  gate,
  MINUTES,
  openRun,
  opens,
  pastRuns,
  poolOf,
  savedOf,
  statsOf,
  type BankExam,
  type Lite,
} from "@/lib/bank";
import type { User } from "@/lib/auth";
import type { Course } from "@/lib/content";
import { fdateS, questionsN } from "@/lib/fmt";
import { BankGo, BankSetup } from "./bank";
import type { IconName } from "./icons";
import { TabLinks } from "./tabs";
import { Bd, Empty, Ic } from "./ui";

export const TABS = [
  ["ch", "التشابترز", "layers"],
  ["mix", "اصنع اختبارك", "edit"],
  ["past", "سابقة", "exam"],
  ["mock", "تجريبية", "timer"],
  ["bad", "للمراجعة", "repeat"],
] as const;

type Card = {
  href: string;
  n: React.ReactNode;
  t: React.ReactNode;
  s: React.ReactNode;
  tone?: string;
  best?: number;
  prog?: number;
  free?: boolean;
  locked?: boolean;
};
const Item = ({ c }: { c: Card }) => (
  <Link className={`bkit ${c.tone ?? ""}`} href={c.href}>
    <span className="n">{c.n}</span>
    <span>
      <b>{c.t}</b>
      <small>{c.s}</small>
      {(c.best !== undefined || c.free) && (
        <span className="row" style={{ gap: 6, marginTop: 4 }}>
          {c.free && <span className="chip ok">مجاني</span>}
          {c.best !== undefined && <span className="chip ok">أفضل نتيجة {Math.round(c.best * 100)}%</span>}
        </span>
      )}
      {!!c.prog && (
        <span className="prog" aria-hidden="true">
          <i style={{ width: `${c.prog}%` }} />
        </span>
      )}
    </span>
    <Ic n={c.locked ? "lock" : "next"} />
  </Link>
);
const Num = ({ n }: { n: IconName }) => <Ic n={n} />;
/** صفحة البنك: تدريب التشابترز، والاختبارات الكاملة، والأخطاء */
export async function BankHome({
  c,
  v,
  tab,
  bank,
  exams,
}: {
  c: Course;
  v: { user: User | null; own: boolean };
  tab: string;
  bank: Lite[];
  exams: BankExam[];
}) {
  const u = v.user,
    [g, names, seen, run, past, saved] = await Promise.all([
      gate(u, c),
      chapterNames(c.id),
      u ? statsOf(u.id, c.id) : new Map<string, { seen: number; ok: boolean }>(),
      u ? openRun(u.id, c.id) : null,
      u ? pastRuns(u.id, c.id) : [],
      u ? savedOf(u.id) : new Set<string>(),
    ]);
  const base = `/exams/${c.slug}`,
    mine = bank.filter((q) => opens(g, q.chapter)),
    wrong = bank.filter((q) => seen.get(q.id)?.ok === false && (g.own || opens(g, q.chapter))),
    kept = bank.filter((q) => saved.has(q.id) && opens(g, q.chapter)),
    best = (key: string) => {
      const l = past.filter((r) => r.key === key && r.total);
      return l.length ? Math.max(...l.map((r) => r.score / r.total)) : undefined;
    },
    chs = [...new Set(bank.flatMap((q) => (q.chapter === null ? [] : [q.chapter])))].sort((a, b) => a - b),
    scn = mine.filter((q) => q.kind === "scn" && q.chapter !== null),
    done = (l: Lite[]) => l.filter((q) => seen.has(q.id)).length,
    answered = !!run && (Object.keys(run.ans).length > 0 || Object.keys(run.marks).length > 0);
  const examCard = (kind: "past" | "mock") =>
    exams
      .filter((e) => e.kind === kind)
      .map((e, k) => {
        const z = examSize(e),
          open = g.own || e.isFree;
        return (
          <Item
            key={e.id}
            c={{
              href: `${base}/start?exam=${e.id}`,
              n: kind === "past" ? <Num n="exam" /> : k + 1,
              t: <Bd>{e.title}</Bd>,
              s: `${questionsN(z.n)}، ${z.marks} درجة`,
              tone: kind === "past" ? "g" : "",
              best: best(`exam:${e.id}`),
              free: e.isFree && !g.own,
              locked: !open,
            }}
          />
        );
      });
  /** أسئلة يرجع لها: اللي حفظها، واللي غلط فيها. كلها، أو تشابتر لحاله */
  const again = (mode: "saved" | "bad", all: Lite[]) => (
    <section className="stackg" style={{ gap: 12 }}>
      <div className="row">
        <h2 style={{ fontSize: 20, margin: 0 }}>{mode === "saved" ? "أسئلة حفظتها" : "أسئلة غلطت فيها"}</h2>
        <span className="sp" />
        {all.length > 0 && (
          <BankGo
            slug={c.slug}
            name="bankStart"
            input={{ courseId: c.id, mode }}
            cls="btn pri"
            warn={answered ? run!.title : undefined}
          >
            حلها كلها ({all.length})
          </BankGo>
        )}
      </div>
      {all.length ? (
        <div className="bklist">
          {[...Map.groupBy(all, (q) => q.chapter ?? 0)]
            .sort((a, b) => (a[0] || 99) - (b[0] || 99))
            .map(([n, l]) => (
              <BankGo
                key={n}
                slug={c.slug}
                name="bankStart"
                input={{ courseId: c.id, mode, chs: [n] }}
                cls={`bkit ${mode === "saved" ? "" : "y"}`}
                warn={answered ? run!.title : undefined}
              >
                <span className="n">{n || <Num n="exam" />}</span>
                <span>
                  <b>{n ? <bdi dir="ltr">Chapter {n}</bdi> : "من الاختبارات الكاملة"}</b>
                  <small>{questionsN(l.length)}</small>
                </span>
                <Ic n="next" />
              </BankGo>
            ))}
        </div>
      ) : (
        <p className="mut" style={{ margin: 0 }}>
          {mode === "saved"
            ? "ما حفظت أسئلة للحين. اضغط النجمة فوق أي سؤال صعب، وتلقاه هنا وقت المراجعة."
            : "ما عندك أخطاء. حل أي اختبار، والأسئلة اللي تغلط فيها تلقاها هنا."}
        </p>
      )}
    </section>
  );
  return (
    <div className="bk bkhome">
      <TabLinks
        label="أقسام البنك"
        cls="bktabs"
        list={TABS.filter(
          ([k]) =>
            (k !== "mock" || exams.some((e) => e.kind === "mock")) &&
            ((k !== "ch" && k !== "mix") || chs.length > 0),
        ).map(([k, t, ic]) => ({
          href: k === "ch" ? base : `${base}?t=${k}`,
          label: (
            <>
              <Ic n={ic} />
              <span>{t}</span>
              {k === "bad" && wrong.length > 0 && (
                <em className="bkn">{wrong.length > 99 ? "99+" : wrong.length}</em>
              )}
            </>
          ),
          on: k === tab,
        }))}
      />
      {run && (
        <Link className="card bkres1" href={`${base}/run/${run.id}`}>
          <span>
            <b>كمّل من وين وقفت</b>
            <small>
              <Bd>{run.title}</Bd>، السؤال {Math.min(run.at + 1, run.qs.length)} من {run.qs.length}
            </small>
          </span>
          <span className="btn pri">كمّل</span>
        </Link>
      )}
      {tab === "ch" && (
        <>
          <div className="bklist">
            {chs.map((n) => {
              const l = bank.filter((q) => q.chapter === n),
                open = opens(g, n),
                d = done(l),
                name = names.get(n);
              return (
                <Item
                  key={n}
                  c={{
                    href: `${base}/start?ch=${n}`,
                    n,
                    t: <bdi dir="ltr">Chapter {n}</bdi>,
                    s: (
                      <>
                        {name && (
                          <>
                            <Bd>{name}</Bd>
                            <br />
                          </>
                        )}
                        {questionsN(l.length)}
                        {d > 0 && `، حليت ${d}`}
                      </>
                    ),
                    best: best(`ch:${n}`),
                    prog: l.length ? (d / l.length) * 100 : 0,
                    free: !g.own && open,
                    locked: !open,
                  }}
                />
              );
            })}
            {scn.length > 0 && (
              <Item
                c={{
                  href: `${base}/start?mode=scn`,
                  n: <Num n="chat" />,
                  t: "أسئلة السيناريو",
                  s: `مواقف قصيرة، وتختار وش اللي يصير. ${questionsN(scn.length)}${done(scn) ? `، حليت ${done(scn)}` : ""}`,
                  tone: "g",
                  prog: (done(scn) / scn.length) * 100,
                }}
              />
            )}
          </div>
          {!g.own && (
            <p className="mut sm" style={{ margin: 0 }}>
              التشابترز المقفلة تفتح لك مع الاشتراك في المادة.{" "}
              <Link href={`/courses/${c.slug}`}>شوف المادة</Link>
            </p>
          )}
        </>
      )}
      {tab === "mix" &&
        (!u ? (
          <Empty>
            <p>سجّل دخولك عشان نصحح لك ونحفظ نتائجك.</p>
            <Link className="btn pri" href={`/login?next=${encodeURIComponent(`${base}?t=mix`)}`}>
              تسجيل / دخول
            </Link>
          </Empty>
        ) : !mine.some((q) => q.chapter !== null) ? (
          <Empty>
            <p>هذا الجزء يفتح لك مع الاشتراك في المادة.</p>
            <Link className="btn pri" href={`/courses/${c.slug}`}>
              شوف المادة
            </Link>
          </Empty>
        ) : (
          <BankSetup
            mode="mix"
            pool={poolOf(bank, g)}
            minutes={MINUTES}
            chapters={chs.map((n) => ({ n, title: names.get(n) ?? "", locked: !opens(g, n) }))}
            courseId={c.id}
            slug={c.slug}
            open={run && { title: run.title, answered }}
          />
        ))}
      {(tab === "past" || tab === "mock") && (
        <>
          {tab === "past" && exams.some((e) => e.kind === "past") && (
            <h2 style={{ fontSize: 20, margin: 0 }}>حلها هنا ويطلع لك التصحيح</h2>
          )}
          <div className="bklist">{examCard(tab)}</div>
        </>
      )}
      {tab === "bad" &&
        (!u ? (
          <Empty>
            <p>سجّل دخولك، والأسئلة اللي تحفظها أو تغلط فيها تلقاها هنا.</p>
            <Link className="btn pri" href={`/login?next=${encodeURIComponent(`${base}?t=bad`)}`}>
              تسجيل / دخول
            </Link>
          </Empty>
        ) : (
          <>
            {again("saved", kept)}
            {again("bad", wrong)}
          </>
        ))}
      {tab !== "past" && past.length > 0 && (
        <details className="card bkpast">
          <summary>
            <b>نتائجك السابقة</b> <span className="chip">{past.length}</span>
            <span className="sp" />
            <span className="chev">
              <Ic n="chev" />
            </span>
          </summary>
          {past.slice(0, 30).map((r) => (
            <Link className="uline" key={r.id} href={`${base}/run/${r.id}`}>
              <span className="sp">
                <Bd>{r.title}</Bd>
                <small className="mut">{fdateS(r.doneAt!)}</small>
              </span>
              <span className="chip">{r.total ? Math.round((r.score / r.total) * 100) : 0}%</span>
            </Link>
          ))}
        </details>
      )}
    </div>
  );
}
