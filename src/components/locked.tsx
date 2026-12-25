import Link from "next/link";
import type { Course, Item, Section, Tree } from "@/lib/content";
import { readiness } from "@/lib/content";
import { count, duration, fdate, freeN, sar } from "@/lib/fmt";
import { DRILL, shortTitle } from "@/lib/labels";
import { priceNow } from "@/lib/price";
import { coverOf } from "./cover";
import { type View, SectionBody } from "./course";
import { LessonBar, LessonNear, Stage } from "./lesson";
import { BackLink } from "./nav";
import { Bd, Ic, TYPE_LABEL } from "./ui";
import { NotifyMe } from "./waitlist";

/** درس مقفل أو ما نزل: يبقى الطالب داخل المادة، ويقدر يرجع أو يكمل أو يفتح المجاني */
export function LockedLesson({
  i,
  c,
  t,
  v,
  sec,
  soon,
  contact,
}: {
  i: { id: string; title: string; publishOn: string | null };
  c: Course;
  t: Tree;
  v: View;
  sec: Section;
  soon: boolean;
  contact: string;
}) {
  const flat = t.items.filter((k) => !k.soon || k.id === i.id),
    at = flat.findIndex((k) => k.id === i.id),
    me = t.items.find((k) => k.id === i.id);
  const near = (k?: Item) => k && { href: `/lesson/${k.id}`, title: shortTitle(k.title) },
    pn = { prev: near(flat[at - 1]), next: near(flat[at + 1]) };
  const free = t.items.filter((k) => k.isFree && k.live).length,
    r = readiness(t),
    rest = sec.items.filter((k) => !k.soon),
    n = rest.findIndex((k) => k.id === i.id) + 1;
  const index = (
    <>
      {t.sections
        .filter((s) => s.items.length)
        .map((s) => (
          <details key={s.id} className={`isec ${s.id === sec.id ? "cur" : ""}`} open={s.id === sec.id}>
            <summary className="isech">
              <span style={{ flex: 1 }}>
                <b>
                  <Bd>{s.title}</Bd>
                </b>
              </span>
              <span className="chev">
                <Ic n="chev" />
              </span>
            </summary>
            <div className="isecb">
              <SectionBody s={s} v={v} cur={i.id} />
            </div>
          </details>
        ))}
    </>
  );
  return (
    <section className={`band lcol cc${coverOf(c)}`}>
      <div className="wrap">
        <div className="ltop">
          <nav className="crumbs" aria-label="مسار التنقل">
            <BackLink cls="cback" href={`/courses/${c.slug}?open=${sec.id}`}>
              <Ic n="prev" />
              <Bd>{c.name}</Bd>
            </BackLink>
            <span>›</span>
            <span>
              <Bd>{sec.title}</Bd>
            </span>
          </nav>
        </div>
        <div className="lsn" data-idx="on">
          <Stage id={i.id}>
            <div className="card lockpage">
              <span className="tic">
                <Ic n={soon ? "clock" : "lock"} />
              </span>
              <div className="row" style={{ justifyContent: "center", marginBottom: 8 }}>
                {me && <span className="chip">{me.drill ? DRILL : TYPE_LABEL[me.type]}</span>}
                {!!me?.durationSec && (
                  <span className="chip">
                    <Ic n="clock" /> {duration(me.durationSec)}
                  </span>
                )}
                <span className="chip warn">{soon ? "قريبًا" : "للمشتركين"}</span>
              </div>
              <h1 style={{ fontSize: "clamp(22px,3.4vw,30px)" }}>
                <Bd>{shortTitle(i.title)}</Bd>
              </h1>
              {soon ? (
                <>
                  <p className="mut">
                    {i.publishOn ? (
                      <>
                        ينزل يوم <b>{fdate(i.publishOn)}</b>.
                      </>
                    ) : (
                      "هذا الدرس يتجهز، وما تحدد موعد نزوله."
                    )}
                    {v.own && " يوصلك إشعار أول ما ينزل."}
                  </p>
                  <div className="row" style={{ justifyContent: "center" }}>
                    <Link className="btn pri" href={`/courses/${c.slug}?open=${sec.id}`}>
                      رجوع للمادة
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <p className="mut">
                    اشترك في <Bd>{c.name}</Bd> وينفتح لك هذا الدرس
                    {r.live > 1 && (
                      <> و{count(r.live - 1, "درس ثاني", "درسين غيره", "دروس غيره", "درسًا غيره")}</>
                    )}
                    ، لين نهاية الفصل.
                  </p>
                  <div className="row" style={{ justifyContent: "center" }}>
                    {r.soon ? (
                      <NotifyMe courseId={c.id} course={c.name} contact={contact} cls="btn pri big" />
                    ) : (
                      <Link className="btn pri big" href={`/checkout/${c.slug}`}>
                        اشترك بـ {sar(priceNow(c))}
                      </Link>
                    )}
                    {free > 0 && (
                      <Link className="btn big" href={`/courses/${c.slug}?free=1#free`}>
                        {freeN(free)}
                      </Link>
                    )}
                  </div>
                </>
              )}
            </div>
            <LessonNear {...pn} />
          </Stage>
          <aside className="idx card" aria-label="دروس القسم">
            {index}
          </aside>
        </div>
      </div>
      <LessonBar
        {...pn}
        tone={`cc${coverOf(c)}`}
        where={
          <>
            <Bd>{sec.title.split("|")[0].trim()}</Bd>
            {n > 0 && (
              <>
                ، {n} من {rest.length}
              </>
            )}
          </>
        }
      >
        {index}
      </LessonBar>
    </section>
  );
}
