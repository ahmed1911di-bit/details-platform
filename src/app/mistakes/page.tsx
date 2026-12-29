import { PageTop } from "@/components/pagetop";
import type { Metadata } from "next";
import Link from "next/link";
import { Solved } from "@/components/answer";
import { BankGo } from "@/components/bank";
import { MistakeCard, LessonLinks, Rich } from "@/components/quiz";
import { Bd, Empty, Ic, NeedLogin } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { openRun } from "@/lib/bank";
import { pubQ } from "@/lib/bank-q";
import { manual } from "@/lib/grade";
import { lessonFinder } from "@/lib/quiz";
import { ago, count, questionsN } from "@/lib/fmt";
import { mistakesOf, type Mistake } from "@/lib/mistakes";
export const metadata: Metadata = { title: "أخطائي", robots: { index: false } };

const Chev = () => (
  <span className="chev">
    <Ic n="chev" />
  </span>
);
export default async function Mistakes() {
  const user = await currentUser();
  if (user?.role !== "student") return <NeedLogin next="/mistakes" />;
  const all = await mistakesOf(user),
    open = all.flatMap((g) => g.open),
    lessons = await lessonFinder(all.flatMap((g) => [...g.open, ...g.fixed]).map((x) => x.q)),
    by = [...Map.groupBy(all, (g) => g.course.id).values()];
  // يبدأ اختبار جديد وعنده واحد ما خلصه في نفس المادة: ننبهه قبل
  const runs = new Map(
    await Promise.all(
      by.map(async (l) => [l[0].course.id, (await openRun(user.id, l[0].course.id))?.title] as const),
    ),
  );
  const cards = (l: Mistake[]) =>
    l
      .filter((x) => !manual(x.q.type))
      .map((x) => (
        <MistakeCard
          key={x.q.id + x.n + +x.at}
          lesson={lessons(x.q)}
          meta={x.n ? `${count(x.n, "مرة", "مرتين", "مرات", "مرة")} · ${ago(x.at)}` : ago(x.at)}
          q={{ ...pubQ(x.q), points: 1 }}
        />
      ));
  return (
    <>
      <PageTop
        art="redo"
        title="أخطائي"
        sub={
          open.length
            ? `${questionsN(open.length)} للمراجعة، مقسمة على التشابترات. لما تجاوب السؤال صح ينشال من هنا.`
            : "كل سؤال تغلط فيه في الاختبارات القصيرة أو بنك الاختبارات يطلع لك هنا."
        }
      />
      <section className="band">
        <div className="wrap stackg" style={{ maxWidth: 820 }}>
          {!open.length && <Empty>{all.length ? "حليت كل أخطائك. ممتاز!" : "ما عندك أخطاء للحين."}</Empty>}
          {by.map((l) => {
            const c = l[0].course,
              n = l.reduce((k, g) => k + g.open.length, 0),
              warn = runs.get(c.id);
            return (
              <div className="stackg" key={c.id}>
                <div className="row">
                  <h2 style={{ margin: 0 }}>
                    <Bd>{c.name}</Bd>
                  </h2>
                  <span className="sp" />
                  {l.filter((g) => g.open.length).length > 1 && (
                    <BankGo
                      slug={c.slug}
                      name="mistakeStart"
                      input={{ courseId: c.id }}
                      cls="btn"
                      warn={warn}
                    >
                      اختبر نفسك فيها كلها ({n})
                    </BankGo>
                  )}
                </div>
                {l.map((g) => {
                  const from = [...Map.groupBy(g.open, (x) => x.item ?? "")],
                    self = g.open.filter((x) => manual(x.q.type)).length;
                  return (
                    <details className="card mkg" key={g.key}>
                      <summary>
                        <span>
                          <b>
                            <Bd>{g.title}</Bd>
                          </b>
                          <small>
                            {g.open.length ? `${questionsN(g.open.length)} للمراجعة` : "حليتها كلها"}
                          </small>
                        </span>
                        {!g.open.length && <Ic n="check" c="donec" />}
                        <Chev />
                      </summary>
                      <div className="mkb">
                        {g.open.length > 0 && (
                          <BankGo
                            slug={c.slug}
                            name="mistakeStart"
                            input={{ courseId: c.id, key: g.key }}
                            cls="btn pri big"
                            warn={warn}
                          >
                            <Ic n="exam" /> اختبر نفسك فيها ({g.open.length})
                          </BankGo>
                        )}
                        {from.map(([k, m]) => (
                          <details className="mkz" key={k}>
                            <summary>
                              <span>
                                <b>
                                  <Bd>{m[0].from}</Bd>
                                </b>
                                <small>{questionsN(m.length)}</small>
                              </span>
                              <Chev />
                            </summary>
                            <div className="mkb">
                              {k && (
                                <Link className="lk" href={`/lesson/${k}`}>
                                  افتح الاختبار نفسه
                                </Link>
                              )}
                              {cards(m)}
                            </div>
                          </details>
                        ))}
                        {self > 0 && (
                          <p className="mut sm" style={{ margin: 0 }}>
                            {questionsN(self)} كتابة كود، تلقاها في «اختبر نفسك فيها».
                          </p>
                        )}
                        {g.fixed.length > 0 && (
                          <details className="mkz">
                            <summary>
                              <span>
                                <b>أسئلة حليتها</b>
                                <small>{questionsN(g.fixed.length)}</small>
                              </span>
                              <Chev />
                            </summary>
                            <div className="mkb">
                              {g.fixed.map(({ q, from: f }) => (
                                <details key={q.id} className="solved">
                                  <summary>
                                    <Ic n="check" c="donec" />
                                    <span style={{ flex: 1, minWidth: 0 }}>
                                      <Rich>{q.prompt}</Rich>
                                      <span className="xs mut" style={{ display: "block" }}>
                                        <Bd>{f}</Bd>
                                      </span>
                                    </span>
                                    <Chev />
                                  </summary>
                                  <div className="bk">
                                    <Solved q={q} />
                                    <LessonLinks list={lessons(q)} />
                                  </div>
                                </details>
                              ))}
                            </div>
                          </details>
                        )}
                      </div>
                    </details>
                  );
                })}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
