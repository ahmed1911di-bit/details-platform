import Link from "next/link";
import type { Course, Item, Section, Tree } from "@/lib/content";
import { percent, readiness, withDividers } from "@/lib/content";
import { count, daysUntil, duration, examWhen, fdateS, people, sar, lessonsN } from "@/lib/fmt";
import type { Pace } from "@/lib/pace";
import { DRILL, shortTitle, splitTitle } from "@/lib/labels";
import { priceNow } from "@/lib/price";
import { CourseArt, coverOf } from "./cover";
import { Left } from "./left";
import { SavedMark } from "./offline";
import { Price } from "./price";
import { NotifyMe } from "./waitlist";
import { BadgeChip, Bar, Bd, Ic, TYPE_LABEL, TypeIcon } from "./ui";

export type View = { own: boolean; student: boolean; staff: boolean; done: Set<string> };
export const canOpen = (i: Item, v: View) => (v.staff && v.own) || (i.live && (i.isFree || v.own));

/** full: برا صفحة المادة، نكتب التشابتر جنب العنوان */
export function ItemRow({ i, v, cur, full }: { i: Item; v: View; cur?: boolean; full?: boolean }) {
  const st = splitTitle(i.title);
  const open = canOpen(i, v),
    meta: string[] = [...(full && st.chapter ? [st.chapter] : []), i.drill ? DRILL : TYPE_LABEL[i.type]];
  if (i.durationSec) meta.push(duration(i.durationSec));
  if (i.type === "exam" && i.videoCount)
    meta.push(count(i.videoCount, "فيديو حل واحد", "فيديوهان للحل", "فيديوهات حل", "فيديو حل"));
  if (i.type === "code" && i.javaCount) meta.push(count(i.javaCount, "ملف واحد", "ملفان", "ملفات", "ملفًا"));
  if (i.minutes) meta.push(`تجريبي · ${i.minutes} دقيقة`);
  const inner = (
    <>
      <TypeIcon t={i.type} />
      <span className="ti">
        <b>
          <Bd>{full ? st.title : shortTitle(i.title)}</Bd>
        </b>
        <span className="xs mut">
          {meta.map((m, k) => (
            <span key={k}>
              {k > 0 && " · "}
              <bdi>{m}</bdi>
            </span>
          ))}
          {open && ((i.type === "video" && !!i.mediaId) || (i.type === "exam" && i.videoCount > 0)) && (
            <SavedMark id={i.id} />
          )}
        </span>
        {i.note && (
          <span className="inote">
            <Bd>{i.note}</Bd>
          </span>
        )}
      </span>
      <span className="st">
        <BadgeChip b={i.badge} />
        {cur && <span className="chip pri">أنت هنا</span>}
        {i.isFree && !i.soon && !v.own && <span className="chip ok">مجاني</span>}
        {i.status === "draft" ? (
          <span className="chip">مسودة</span>
        ) : i.soon ? (
          <span className="chip warn">
            <Ic n="clock" /> قريبًا{i.publishOn ? ` · ${fdateS(i.publishOn)}` : ""}
          </span>
        ) : (
          !open && (
            <span className="chip">
              <Ic n="lock" /> مقفل
            </span>
          )
        )}
        {v.student && v.done.has(i.id) && (
          <span className="donec" title="مكتمل">
            <Ic n="check" />
            <span className="sr">مكتمل</span>
          </span>
        )}
      </span>
    </>
  );
  return i.soon && !(v.staff && v.own) ? (
    <div className="it soon">{inner}</div>
  ) : (
    <Link
      className={`it ${cur ? "cur" : ""}`}
      href={`/lesson/${i.id}`}
      prefetch={false}
      aria-current={cur ? "true" : undefined}
    >
      {inner}
    </Link>
  );
}

/** محتوى قسم: العناصر بدون مجلد ثم المجلدات القابلة للفتح */
export function SectionBody({
  s,
  v,
  cur,
  forceOpen,
}: {
  s: Section;
  v: View;
  cur?: string;
  forceOpen?: boolean;
}) {
  const rows = (l: Item[], folderId: string | null) =>
    withDividers(l, forceOpen ? [] : s.dividers, folderId).map((x) =>
      "d" in x ? (
        <div className="dvd" key={x.d.id} role="heading" aria-level={4}>
          <Bd>{x.d.title}</Bd>
        </div>
      ) : (
        <ItemRow key={x.i.id} i={x.i} v={v} cur={x.i.id === cur} />
      ),
    );
  const fold = (f: Section["folders"][number]): React.ReactNode => {
    const subs = s.folders.filter((x) => x.parentId === f.id),
      all = [...f.items, ...subs.flatMap((x) => x.items)],
      p = percent(all, v.done);
    if (forceOpen && !all.length) return null;
    return (
      <details
        key={f.id}
        id={cur ? undefined : `f-${f.id}`}
        className="fold"
        open={forceOpen || all.some((i) => i.id === cur)}
      >
        <summary className="foldh">
          <Ic n="folder" />
          <b>
            <Bd>{f.name}</Bd>
          </b>
          <span className="sp" />
          {v.student && all.length > 0 && <span className="xs mut">{p}%</span>}
          {v.student && p === 100 && <Ic n="check" c="donec" />}
          <span className="chev">
            <Ic n="chev" />
          </span>
        </summary>
        <div className="foldb">
          {rows(f.items, f.id)}
          {subs.map(fold)}
          {!f.items.length && !subs.length && (
            <div className="xs mut" style={{ padding: "10px 34px" }}>
              ما نزل شي في هذا المجلد للحين
            </div>
          )}
        </div>
      </details>
    );
  };
  return (
    <>
      {rows(s.loose, null)}
      {s.folders.filter((f) => !f.parentId).map(fold)}
      {!s.items.length && !s.folders.length && <div className="empty">ما نزل شي في هذا القسم للحين</div>}
    </>
  );
}

export function CourseCard({ c, t, v, contact }: { c: Course; t: Tree; v: View; contact?: string }) {
  const p = percent(t.items, v.done),
    soon = readiness(t).soon;
  return (
    <div className="card ccard">
      <div className={`cover cv${coverOf(c)}`}>
        <div>
          <h3>
            <Bd>{c.name}</Bd>
          </h3>
          <span>
            <bdi>{c.code}</bdi>
          </span>
        </div>
        <CourseArt k={coverOf(c)} />
      </div>
      <b>
        <Bd>{c.nameAr}</Bd>
      </b>
      <p className="sm mut" style={{ margin: 0 }}>
        <Bd>{c.description}</Bd>
      </p>
      <span style={{ flex: 1 }} />
      {v.student ? (
        <>
          <div>
            <div className="row sm">
              <span>تقدّمك</span>
              <span className="sp" />
              <b>{p}%</b>
            </div>
            <Bar p={p} />
          </div>
          <Link className="btn pri" href={`/courses/${c.slug}`}>
            ادخل المادة
          </Link>
        </>
      ) : v.staff ? (
        <Link className="btn soft" href={`/courses/${c.slug}`}>
          عرض المادة
        </Link>
      ) : soon ? (
        <>
          <div>
            <span className="chip warn">
              <Ic n="clock" /> قريبًا
            </span>
          </div>
          <div className="row">
            <NotifyMe courseId={c.id} course={c.name} contact={contact} cls="btn soft grow" />
            <Link className="btn" href={`/courses/${c.slug}`}>
              التفاصيل
            </Link>
          </div>
        </>
      ) : (
        <>
          <div className="price">
            <Price c={c} /> <small>للفصل الدراسي</small>
          </div>
          <div className="row">
            <Link className="btn pri" href={`/checkout/${c.slug}`} style={{ flex: 1 }}>
              اشترك الآن
            </Link>
            <Link className="btn" href={`/courses/${c.slug}`}>
              التفاصيل
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
/** كم نزل من المادة، عشان الطالب يشتري وهو عارف */
export function Ready({ t }: { t: Tree }) {
  const { live, total, full } = readiness(t);
  if (full) return null;
  return (
    <div className="cin">
      <Ic n="layers" />
      <div>
        <b>
          {live
            ? `نزل ${live} من ${count(total, "درس واحد", "درسين", "دروس", "درسًا")}`
            : "ما نزلت دروس هذه المادة للحين"}
        </b>
        <div className="xs mut">
          {live
            ? "الباقي مكتوب عليه «قريبًا»، وينزل خلال الفصل."
            : "تقدر تشوف التشابترز اللي بتغطيها المادة تحت."}
        </div>
        {live > 0 && <Bar p={Math.max(1, Math.round((live / total) * 100))} label="المحتوى اللي نزل" />}
      </div>
    </div>
  );
}
/** قروبات المادة: للمشترك فقط، واللي ما له رابط ما يظهر */
export function CourseGroups({ c, center }: { c: Pick<Course, "groupUrl" | "alertsUrl">; center?: boolean }) {
  if (!c.groupUrl && !c.alertsUrl) return null;
  const go = (href: string, icon: "users" | "mega", t: string) =>
    href && (
      <a className="btn soft" href={href} target="_blank" rel="noopener noreferrer">
        <Ic n={icon} /> {t}
      </a>
    );
  return (
    <div className="row" style={{ marginTop: 14, justifyContent: center ? "center" : undefined }}>
      {go(c.groupUrl, "users", "قروب المناقشة")}
      {go(c.alertsUrl, "mega", "قروب التنبيهات")}
    </div>
  );
}
/** عرض المجموعات: يوديه لصفحة إنشاء الرابط */
export function GroupOffer({
  c,
}: {
  c: Pick<Course, "slug" | "price" | "salePrice" | "saleUntil" | "groupPrice" | "groupMin">;
}) {
  if (!c.groupPrice || c.groupPrice >= priceNow(c)) return null;
  return (
    <div className="goffer sm">
      <Ic n="users" />
      <span>
        <b>معك مجموعة؟</b> {sar(c.groupPrice)} للشخص إذا كنتم {people(c.groupMin)}
      </span>
      <Link className="btn" href={`/group/new?c=${c.slug}`}>
        اشتراك مجموعة
      </Link>
    </div>
  );
}

/** دفع ضمن مجموعة وينتظر اكتمالها */
export const GroupWait = ({ g }: { g: { code: string; paid: number; min: number; name: string } }) => (
  <div className="alert info" style={{ marginTop: 14 }}>
    <Ic n="users" />
    <span style={{ flex: "1 1 200px" }}>
      <b>
        وصلنا دفعك في مجموعة <Bd>{g.name}</Bd>.
      </b>{" "}
      دفع {g.paid} من {g.min}، وتنفتح لك المادة أول ما تتفعل المجموعة.
    </span>
    <Link className="btn" href={`/group/${g.code}`}>
      افتح المجموعة
    </Link>
  </div>
);

export function Countdown({
  e,
  course,
  pace,
}: {
  e: { name: string; day: string; time: string | null; planId: string | null };
  course: string;
  pace?: Pace | null;
}) {
  const n = daysUntil(e.day);
  return (
    <div className={`cd ${n <= 3 ? "hot" : ""}`}>
      <Ic n="timer" />
      <div>
        <b>
          <Bd>{e.name}</Bd> <Bd>{course}</Bd> <Left day={e.day} time={e.time} />
        </b>
        <div className="xs">{examWhen(e.day, e.time)}</div>
        {pace && (
          <div className="pace">
            {!pace.left
              ? pace.soon
                ? "خلصت كل اللي نزل من دروسه."
                : "خلصت كل دروسه. ممتاز!"
              : n < 1
                ? `باقي لك ${lessonsN(pace.left)} من خطته.`
                : pace.left <= n
                  ? `باقي لك ${lessonsN(pace.left)}. درس واحد باليوم يكفي.`
                  : `باقي لك ${lessonsN(pace.left)}، يعني ${lessonsN(pace.perDay)} باليوم وتخلص قبله.`}
          </div>
        )}
      </div>
      <span className="sp" />
      {e.planId && (
        <Link className="btn" href={`/plan/${e.planId}`}>
          <Ic n="list" /> خطة المذاكرة
        </Link>
      )}
    </div>
  );
}
