import Link from "next/link";
import type { Course, Item, Section, Tree } from "@/lib/content";
import { percent, stats } from "@/lib/content";
import { count, days, daysUntil, duration, elements, fdate, fdateS, sar } from "@/lib/fmt";
import { BadgeChip, Bar, Bd, Ic, shortName, TYPE_LABEL, TypeIcon } from "./ui";

export type View = { own: boolean; student: boolean; staff: boolean; done: Set<string> };
export const canOpen = (i: Item, v: View) => (v.staff && v.own) || (i.live && (i.isFree || v.own));

export function ItemRow({ i, v, cur }: { i: Item; v: View; cur?: boolean }) {
  const open = canOpen(i, v), meta: string[] = [TYPE_LABEL[i.type]];
  if (i.durationSec) meta.push(duration(i.durationSec));
  if (i.type === "exam" && i.videoCount) meta.push(count(i.videoCount, "فيديو حل واحد", "فيديوهان للحل", "فيديوهات حل", "فيديو حل"));
  if (i.type === "code" && i.javaCount) meta.push(count(i.javaCount, "ملف واحد", "ملفان", "ملفات", "ملفًا"));
  if (i.minutes) meta.push(`تجريبي · ${i.minutes} دقيقة`);
  const inner = (
    <><TypeIcon t={i.type} /><span className="ti"><b><Bd>{i.title}</Bd></b><span className="xs mut">{meta.map((m, k) => <span key={k}>{k > 0 && " · "}<bdi>{m}</bdi></span>)}</span>{i.note && <span className="inote"><Bd>{i.note}</Bd></span>}</span>
      <span className="st"><BadgeChip b={i.badge} />
        {cur && <span className="chip pri">أنت هنا</span>}
        {i.isFree && !i.soon && !v.own && <span className="chip ok">مجاني</span>}
        {i.status === "draft" ? <span className="chip">مسودة</span> : i.soon ? <span className="chip warn"><Ic n="clock" /> قريبًا{i.publishOn ? ` · ${fdateS(i.publishOn)}` : ""}</span> : !open && <span className="chip"><Ic n="lock" /> مقفل</span>}
        {v.student && v.done.has(i.id) && <span className="donec" title="مكتمل"><Ic n="check" /><span className="sr">مكتمل</span></span>}
      </span></>
  );
  return i.soon && !(v.staff && v.own) ? <div className="it soon">{inner}</div> : <Link className={`it ${cur ? "cur" : ""}`} href={`/lesson/${i.id}`} prefetch={false} aria-current={cur ? "true" : undefined}>{inner}</Link>;
}

/** محتوى قسم: العناصر بدون مجلد ثم المجلدات القابلة للفتح */
export function SectionBody({ s, v, cur, openFirst, forceOpen }: { s: Section; v: View; cur?: string; openFirst?: boolean; forceOpen?: boolean }) {
  return (
    <>{s.loose.map((i) => <ItemRow key={i.id} i={i} v={v} cur={i.id === cur} />)}
      {s.folders.filter((f) => f.items.length || !forceOpen).map((f, k) => {
        const p = percent(f.items, v.done);
        return (
          <details key={f.id} className="fold" open={forceOpen || f.items.some((i) => i.id === cur) || (openFirst && k === 0)}>
            <summary className="foldh"><Ic n="folder" /><b>{f.name}</b><span className="xs mut">{elements(f.items.length)}</span><span className="sp" />{v.student && f.items.length > 0 && <span className="xs mut">{p}%</span>}{v.student && p === 100 && <Ic n="check" c="donec" />}<span className="chev"><Ic n="chev" /></span></summary>
            <div className="foldb">{f.items.map((i) => <ItemRow key={i.id} i={i} v={v} cur={i.id === cur} />)}{!f.items.length && <div className="xs mut" style={{ padding: "10px 34px" }}>ما نزل شي في هذا المجلد للحين</div>}</div>
          </details>
        );
      })}
      {!s.items.length && !s.folders.length && <div className="empty">ما نزل شي في هذا القسم للحين</div>}</>
  );
}

export function CourseCard({ c, t, v }: { c: Course; t: Tree; v: View }) {
  const s = stats(t), p = percent(t.items, v.done);
  return (
    <div className="card ccard">
      <div className="top"><span className={`cico t-${["video", "exam", "text"][c.position % 3]}`} aria-hidden="true">{shortName(c.name)}</span><div><h3 style={{ margin: 0 }}><Bd>{c.name}</Bd></h3><span className="xs mut"><bdi className="mono">{c.code}</bdi> · {c.nameAr}</span></div></div>
      <p className="sm mut" style={{ margin: 0 }}><Bd>{c.description}</Bd></p>
      <CourseNumbers s={s} />
      <span style={{ flex: 1 }} />
      {v.student ? <><div><div className="row sm"><span>تقدّمك</span><span className="sp" /><b>{p}%</b></div><Bar p={p} /></div><Link className="btn pri" href={`/courses/${c.slug}`}>ادخل المادة</Link></>
        : v.staff ? <Link className="btn soft" href={`/courses/${c.slug}`}>عرض المادة</Link>
          : <><div className="price">{sar(c.price)} <small>· للفصل الدراسي</small></div><div className="row"><Link className="btn pri" href={`/checkout/${c.slug}`} style={{ flex: 1 }}>اشترك الآن</Link><Link className="btn" href={`/courses/${c.slug}`}>التفاصيل</Link></div></>}
    </div>
  );
}
export const CourseNumbers = ({ s }: { s: ReturnType<typeof stats> }) => (
  <div className="row sm mut"><span><Ic n="layers" /> {count(s.sections, "قسم واحد", "قسمان", "أقسام", "قسمًا")}</span><span>· {elements(s.items)}</span>{s.seconds > 0 && <span><Ic n="clock" /> {duration(s.seconds)}</span>}{s.soon > 0 && <span>· {s.soon} قريبًا</span>}</div>
);

/** عرض المجموعات: يفتح واتساب برسالة جاهزة، والمدرس يعطيهم كوبون */
export function GroupOffer({ c, whatsapp }: { c: Pick<Course, "name" | "groupPrice" | "groupMin">; whatsapp: string }) {
  if (!c.groupPrice) return null;
  const msg = `السلام عليكم، ودنا نشترك في ${c.name} كمجموعة من ${c.groupMin} أشخاص أو أكثر`;
  return <div className="goffer sm"><Ic n="users" /><span><b>{c.groupMin} أشخاص أو أكثر؟</b> {sar(c.groupPrice)} للشخص</span><a className="btn" href={whatsapp ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(msg)}` : "/contact"} {...(whatsapp ? { target: "_blank", rel: "noopener" } : {})}>اشتركوا كمجموعة</a></div>;
}

export function Countdown({ e, course, href }: { e: { name: string; day: string; planId: string | null }; course: string; href?: string }) {
  const n = daysUntil(e.day);
  return (
    <div className={`cd ${n <= 3 ? "hot" : ""}`}><Ic n="timer" /><div><b><Bd>{e.name}</Bd> <Bd>{course}</Bd> {n === 0 ? "اليوم" : n === 1 ? "بكرة" : `بعد ${days(n)}`}</b><div className="xs">{fdate(e.day)}</div></div><span className="sp" />{e.planId && href && <Link className="btn" href={href}><Ic n="list" /> خطة المذاكرة</Link>}</div>
  );
}
