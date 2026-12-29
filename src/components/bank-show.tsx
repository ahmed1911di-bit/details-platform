"use client";
import type { AnswerValue } from "@/db/schema";
import type { JErr } from "@/lib/bank-types";
import { blanksIn, full, linesOf, picksOf, textOf, type Reveal } from "@/lib/bank-q";
import { BLANK } from "@/lib/labels";
import { FigView, Hl, OptBody, Pics, Prompt, Rich } from "./qx";
import { inset } from "./blanks";
import type { PubQ } from "./quiz";
import { Ic } from "./ui";

export const Bulb = () => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M9 18h6M10 21h4" />
    <path d="M8.5 15a6 6 0 1 1 7 0c-.6.5-.9 1.2-1 2h-5c-.1-.8-.4-1.5-1-2z" />
  </svg>
);
/** كود مرقم بألوانه. bad = أسطر عليها خطأ، hit = أسطر الخطأ الصحيحة */
export const Code = ({ code, bad = [], hit = [] }: { code: string; bad?: number[]; hit?: number[] }) => (
  <div className="cb" dir="ltr" tabIndex={0} role="region" aria-label="الكود">
    {code.split("\n").map((l, i) => (
      <div key={i} className={`cbl ${hit.includes(i + 1) ? "hit" : bad.includes(i + 1) ? "miss" : ""}`}>
        <span className="cbn" aria-hidden="true">
          {i + 1}
        </span>
        <Hl>{l}</Hl>
      </div>
    ))}
  </div>
);
const Java = ({ e }: { e?: JErr | null }) =>
  e ? (
    <p className="jm">
      <b>Java:</b> <Rich>{e.a}</Rich> {e.m && <span className="en">{e.m}</span>}
    </p>
  ) : null;
/** جواب الطالب وتحته الصحيح */
const Diff = ({ no, ys }: { no?: string | null; ys?: string | null }) => (
  <div className="df" dir="ltr">
    {no != null && (
      <div className="no">
        <Ic n="x" />
        <code>{no || "(حذفت السطر)"}</code>
      </div>
    )}
    {ys != null && (
      <div className="ys">
        <Ic n="check" />
        <code>{ys.replace(/ {2,}(?=\S)/g, " ")}</code>
      </div>
    )}
  </div>
);
const Why = ({ t }: { t?: string }) =>
  t ? (
    <p className="wy">
      <Bulb />
      <span>
        <Rich>{t}</Rich>
      </span>
    </p>
  ) : null;
const tone = (r: Reveal) => (r.empty ? "b" : r.g.p ? "h" : full(r.g.s) ? "g" : r.g.s <= 0.001 ? "b" : "h");
export const toneOf = tone;

function Verdict({ q, r, again }: { q: PubQ; r: Reveal; again?: () => void }) {
  const t = tone(r),
    { g } = r;
  const part = g.blanks
    ? `${g.blanks.filter(Boolean).length} من ${g.blanks.length} فراغات صح`
    : g.errs && g.errs.length > 1
      ? `${g.errs.filter((x) => x.ok).length} من ${g.errs.length} تصحيحها صح`
      : g.errs
        ? "حددت السطر بس"
        : q.type === "code" && !r.m.rub && r.m.code?.ok === false
          ? "فيه ايرور في كودك"
          : r.rubs.length
            ? `${g.rub?.length ?? 0} من ${r.rubs.length} نقاط`
            : "جزء منها صح";
  return (
    <div className={`vd ${t}`}>
      <Ic n={t === "g" ? "check" : t === "b" ? "x" : "edit"} />
      <b>
        {r.empty
          ? "ما جاوبت على هذا السؤال"
          : g.p
            ? "صحّح الباقي بنفسك"
            : t === "g"
              ? "إجابتك صح"
              : t === "b" && !(r.m.code?.ok === false)
                ? "إجابتك غلط"
                : part}
      </b>
      {again && (
        <button type="button" className="btn s" onClick={again}>
          <Ic n="undo" /> حاول ثانية
        </button>
      )}
    </div>
  );
}

/** السؤال بعد كشف الجواب. mark: الطالب يعدل تصحيح نفسه */
export function Shown({
  q,
  a,
  r,
  again,
  mark,
}: {
  q: PubQ;
  a: AnswerValue | undefined;
  r: Reveal;
  again?: () => void;
  mark?: (x: { me?: Record<string, boolean>; rub?: number[] }) => void;
}) {
  const { g, m } = r,
    bad = !full(g.s),
    me = m.me ?? {},
    say = (k: number, v: boolean | null) => {
      const x = { ...me };
      if (v === null) delete x[k];
      else x[k] = v;
      mark?.({ me: x });
    };
  const verdict = <Verdict q={q} r={r} again={again} />;
  const why = (r.ex || r.exImg?.length) && (
    <div className={`why ${bad ? "" : "soft"}`}>
      <Bulb />
      <div>
        <b>التوضيح</b>
        {r.ex && (
          <p style={{ whiteSpace: "pre-wrap" }}>
            <Rich>{r.ex}</Rich>
          </p>
        )}
        <Pics ids={r.exImg} />
      </div>
    </div>
  );
  if (q.type === "mcq" || q.type === "multi") {
    const mine = picksOf(a);
    return (
      <>
        {q.code && <Code code={q.code} />}
        {q.options.map((o, k) => {
          const ok = r.right.includes(k),
            on = mine.includes(k);
          return (
            <div
              key={k}
              className={`opt ${ok ? "right" : on ? "wrong" : "off"}`}
              style={{ cursor: "default" }}
            >
              <span className={`mk ${on ? "on" : ""}`} aria-hidden="true" />
              <OptBody text={o} pic={q.img?.o?.[k]} />
              {ok ? (
                <>
                  <span className="sr">الصحيحة</span>
                  <Ic n="check" />
                </>
              ) : (
                on && (
                  <>
                    <span className="sr">إجابتك</span>
                    <Ic n="x" />
                  </>
                )
              )}
            </div>
          );
        })}
        <div className="fb">
          {verdict}
          {why}
        </div>
      </>
    );
  }
  if (q.type === "output") {
    const l = r.out.split("\n").filter((x) => x.trim());
    return (
      <>
        <Code code={q.code} />
        {!r.empty && (
          <>
            <p className="mut sm">جوابك</p>
            {/* لون كل سطر من جوابه: صح أو غلط. والمخرج الصحيح تحته كله أخضر */}
            <pre className="ans lns" dir="ltr">
              {g.rows
                ? textOf(a)
                    .split("\n")
                    .filter((x) => x.trim())
                    .map((x, k) => (
                      <span key={k} className={g.rows![k] ? "y" : "n"}>
                        {x}
                      </span>
                    ))
                : textOf(a)}
            </pre>
          </>
        )}
        <div className="fb">
          {verdict}
          {g.nl && <p className="bknote">الكلام صح، بس انتبه: أماكن السطر الجديد تفرق.</p>}
          <h4>المخرج الصحيح</h4>
          <pre className="ans lns" dir="ltr">
            {l.map((x, k) => (
              <span key={k} className="y">
                {x}
              </span>
            ))}
          </pre>
          {why}
        </div>
      </>
    );
  }
  if (q.type === "error") {
    const v = linesOf(a),
      all = r.errs.flatMap((e) => e.l),
      hit = r.errs.map((e) => v.lines.find((x) => e.l.includes(x)) ?? e.l[0]);
    return (
      <>
        <Code code={q.code} hit={hit} bad={v.lines.filter((x) => !all.includes(x))} />
        <div className="fb">
          {verdict}
          {r.errs.map((e, k) => {
            const d = g.errs![k],
              j = m.parts?.[k];
            return (
              <div className="e1" key={k}>
                <div className="row">
                  <span className={`chip ${d.ok ? "ok" : "bad"}`}>السطر {d.l || e.l[0]}</span>
                  <span className={`sm ${d.ok ? "okt" : "badt"}`}>
                    {!d.l
                      ? "ما حددته"
                      : d.ok
                        ? j?.v && !d.same
                          ? "صح، جربناه على Java واشتغل"
                          : "صح"
                        : d.n
                          ? "حددت السطر، وما عدلته"
                          : d.ok === false
                            ? "التعديل غلط"
                            : ""}
                  </span>
                </div>
                {d.l > 0 && !d.n && d.ok ? (
                  <Diff ys={d.f.trim() || "(حذفت السطر)"} />
                ) : (
                  <Diff no={d.l > 0 && !d.n ? d.f.trim() : null} ys={e.f} />
                )}
                {d.l > 0 && !d.n && !d.ok && <Java e={j?.e} />}
                {d.ok && !d.same && (
                  <p className="mut sm">
                    النموذجي:{" "}
                    <code dir="ltr" style={{ unicodeBidi: "isolate" }}>
                      {e.f}
                    </code>
                  </p>
                )}
                <Why t={e.ex} />
                {d.self && mark && (
                  <div className="yn">
                    <span className="sm mut">قارن تعديلك بالتصحيح:</span>
                    <button
                      type="button"
                      className="btn y"
                      aria-pressed={me[k] === true}
                      onClick={() => say(k, true)}
                    >
                      تعديلي صح
                    </button>
                    <button
                      type="button"
                      className="btn x"
                      aria-pressed={me[k] === false}
                      onClick={() => say(k, false)}
                    >
                      غلط
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {why}
        </div>
      </>
    );
  }
  if (q.type === "complete") {
    const v = blanksIn(a),
      ok = g.blanks!;
    let k = -1;
    const look = r.blanks.map((_, j) => j).filter((j) => !ok[j] || me[j] || r.bw[j]);
    return (
      <>
        <div style={{ marginTop: 14 }}>{verdict}</div>
        <p className="mut sm" style={{ margin: "12px 0 0" }}>
          الأخضر صح، والأحمر غلط وجنبه الجواب الصحيح.
        </p>
        <div className="cb fill" dir="ltr" role="region" aria-label="الكود" tabIndex={0}>
          {q.code.split("\n").map((l, i) => (
            <div className="cbl" key={i}>
              <span className="cbn" aria-hidden="true">
                {i + 1}
              </span>
              <span className="cbt" style={inset(l)}>
                {l.split(BLANK).map((t, j) => {
                  if (!j) return <Hl key={j}>{t}</Hl>;
                  const n = ++k;
                  return (
                    <span key={j}>
                      <span className={`blk ${ok[n] ? "good" : "badc"}`}>
                        {ok[n] ? "✓" : "✗"} {v[n]?.trim() || <small>فاضي</small>}
                      </span>
                      {!ok[n] && <span className="blk fixd">{r.blanks[n]}</span>}
                      <Hl>{t}</Hl>
                    </span>
                  );
                })}
              </span>
            </div>
          ))}
        </div>
        <div className="fb">
          {look
            .filter((j) => !ok[j] || me[j])
            .map((j) => {
              const p = m.parts?.[j],
                y = v[j]?.trim();
              return (
                <div className="e1" key={j}>
                  <div className="row">
                    <span className={`chip ${ok[j] ? "ok" : "bad"}`}>الفراغ {j + 1}</span>
                    {!y && <span className="sm mut">تركته فاضي</span>}
                  </div>
                  <Diff no={y && !ok[j] ? y : null} ys={r.blanks[j]} />
                  {!ok[j] && <Java e={p?.e} />}
                  {!ok[j] && p?.h && <p className="jm">{p.h}</p>}
                  {!ok[j] && p?.o && (
                    <p className="jm">
                      <b>جربناه:</b> <Rich>{p.o}</Rich>
                    </p>
                  )}
                  <Why t={r.bw[j]} />
                  {y && !p?.e && !p?.h && mark && (
                    <div className="yn">
                      {p?.c && <span className="sm mut">كودك ما فيه ايرور، بس يختلف عن النموذجي.</span>}
                      <button
                        type="button"
                        className="btn y"
                        aria-pressed={!!me[j]}
                        onClick={() => say(j, me[j] ? null : true)}
                      >
                        جوابي صح بطريقة ثانية
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          {why}
        </div>
      </>
    );
  }
  // اكتب الكود، والمقالي
  const src = textOf(a),
    c = m.code;
  return (
    <>
      {q.type === "code" && q.code && q.show && <Code code={q.code} />}
      {!r.empty && (
        <>
          <p className="mut sm" style={{ margin: "12px 0 0" }}>
            {q.type === "code" ? "كودك" : "إجابتك"}
          </p>
          {q.type === "code" ? (
            <Code code={src.replace(/\t/g, "    ")} bad={(c?.ok ? [] : (c?.e ?? [])).map((x) => x.l)} />
          ) : (
            <p className="essay">
              <Rich>{src}</Rich>
            </p>
          )}
        </>
      )}
      <div className="fb">
        {verdict}
        {!r.empty &&
          q.type === "code" &&
          (c ? (
            c.ok ? (
              <>
                <p className="jok">
                  <Ic n="check" />
                  <span>
                    كودك ما فيه ايرور
                    {c.sig
                      ? "، بس اسم أو نوع يختلف عن المطلوب في السؤال."
                      : c.same === true || (c.r && c.r.every(Boolean))
                        ? " وسوى المطلوب."
                        : c.same === false
                          ? "، بس المخرج يختلف عن المطلوب."
                          : c.r
                            ? "، بس ما سوى كل المطلوب."
                            : ". قارنه بالحل النموذجي."}
                  </span>
                </p>
                <Java e={c.sig ?? (c.same === false ? c.e?.[0] : null)} />
                {!!c.o?.trim() && (
                  <>
                    <h4>طبع كودك</h4>
                    <pre className="ans" dir="ltr">
                      {c.o}
                    </pre>
                  </>
                )}
                {c.same === false && c.want && (
                  <>
                    <h4>المطلوب</h4>
                    <pre className="ans good" dir="ltr">
                      {c.want}
                    </pre>
                  </>
                )}
              </>
            ) : (
              c.e?.map((x, i) => (
                <div className="je" key={i}>
                  <b>السطر {x.l}</b> <Rich>{x.a}</Rich>
                  <div className="en">{x.m}</div>
                </div>
              ))
            )
          ) : (
            m.off && <p className="bknote">ما قدرنا نوصل لـ Java الحين، فقارن كودك بالنموذجي وصحّح لنفسك.</p>
          ))}
        {!r.empty && r.rubs.length > 0 && (
          <>
            <h4>النقاط المطلوبة</h4>
            {mark && <p className="mut sm">تصحيح تلقائي. إذا شفت نقطة انحسبت غلط، عدّلها بنفسك.</p>}
            <div className="rub">
              {r.rubs.map((x, k) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    disabled={!mark}
                    checked={!!g.rub?.includes(k)}
                    onChange={(e) =>
                      mark?.({
                        rub: e.target.checked
                          ? [...(g.rub ?? []), k].sort((x, y) => x - y)
                          : (g.rub ?? []).filter((y) => y !== k),
                      })
                    }
                  />
                  <span dir="auto">{x}</span>
                </label>
              ))}
            </div>
          </>
        )}
        {!r.empty && !r.rubs.length && mark && (
          <div className="yn">
            <span className="sm mut">قارن إجابتك بالنموذجية، وصحّح لنفسك:</span>
            {["غلط", "جزء منها صح", "صح"].map((t, k) => (
              <button
                key={t}
                type="button"
                className={`btn ${k ? "y" : "x"}`}
                aria-pressed={!g.p && g.rub?.[0] === k}
                onClick={() => mark({ rub: [k] })}
              >
                {t}
              </button>
            ))}
          </div>
        )}
        {r.model && (
          <>
            <h4>الإجابة النموذجية</h4>
            {q.type === "code" ? (
              <Code code={r.model} />
            ) : (
              <p className="essay">
                <Rich>{r.model}</Rich>
              </p>
            )}
          </>
        )}
        {why}
      </div>
    </>
  );
}

/** نص السؤال وصوره ورسمته، بدون مكان الإجابة */
export const Ask = ({ q }: { q: PubQ }) => (
  <>
    {q.prompt && <Prompt>{q.prompt}</Prompt>}
    <Pics ids={q.img?.q} />
    {q.fig && <FigView f={q.fig} />}
    {q.exp && (
      <>
        <p className="mut sm" style={{ margin: "10px 0 4px" }}>
          المخرج المطلوب
        </p>
        <pre className="ans" dir="ltr">
          {q.exp}
        </pre>
      </>
    )}
  </>
);
