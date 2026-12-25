import { priceNow } from "@/lib/price";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GroupCreate, GroupPay, GroupShare } from "@/components/group";
import { Bd, Ic, Lock } from "@/components/ui";
import { currentUser, isStaff } from "@/lib/auth";
import { activeEnrollments, courseBySlug, currentTerm, publicTree, readiness } from "@/lib/content";
import { env, siteUrl } from "@/lib/env";
import { fdate, people, sar } from "@/lib/fmt";
import { groupByCode, isOpen, pendingGroups } from "@/lib/groups";
export const metadata: Metadata = { title: "اشتراك مجموعة", robots: { index: false } };

const Steps = ({ min, price }: { min: number; price: number }) => (
  <ol className="gsteps">
    <li>أرسل الرابط لمجموعتك.</li>
    <li>كل واحد يدخل ويدفع {sar(price)} لنفسه.</li>
    <li>أول ما يدفع {people(min)}، تنفتح المادة للكل. واللي يجي بعدهم ينضم بنفس السعر.</li>
  </ol>
);

/** /group/new?c=java-2 لإنشاء مجموعة، و /group/<code> للانضمام ومتابعة العدد */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ c?: string }>;
}) {
  const [{ code }, sp, user, term] = await Promise.all([params, searchParams, currentUser(), currentTerm()]);
  const wrap = (x: React.ReactNode) => (
    <section className="band">
      <div className="wrap stackg" style={{ maxWidth: 620 }}>
        {x}
      </div>
    </section>
  );
  if (code === "new") {
    const c = await courseBySlug(sp.c ?? "");
    if (!c || c.hidden || !c.groupPrice || c.groupPrice >= priceNow(c) || readiness(await publicTree(c)).soon)
      notFound();
    return wrap(
      <>
        <h1 style={{ margin: 0 }}>
          اشتراك مجموعة في <Bd>{c.name}</Bd>
        </h1>
        <div className="card stackg">
          <div className="row">
            <span className="price">{sar(c.groupPrice)}</span>
            <span className="sm mut">للشخص بدل {sar(priceNow(c))}</span>
          </div>
          <Steps min={c.groupMin} price={c.groupPrice} />
          {!term ? (
            <p className="mut" style={{ margin: 0 }}>
              التسجيل مقفل لين يبدأ الفصل الجاي.
            </p>
          ) : !user ? (
            <Link
              className="btn pri big"
              href={`/login?next=${encodeURIComponent(`/group/new?c=${c.slug}`)}`}
            >
              سجّل دخولك وأنشئ المجموعة
            </Link>
          ) : isStaff(user) ? (
            <p className="mut" style={{ margin: 0 }}>
              المجموعات ينشئها الطلاب، وتتابعها من لوحة التحكم.
            </p>
          ) : (
            <GroupCreate courseId={c.id} />
          )}
        </div>
      </>,
    );
  }
  const x = await groupByCode(code);
  if (!x)
    return (
      <Lock icon="users" title="الرابط غير صحيح">
        <p className="mut">تأكد من الرابط، أو اطلبه من صاحب المجموعة مرة ثانية.</p>
        <Link className="btn" href="/">
          الرئيسية
        </Link>
      </Lock>
    );
  const { g, c, paid } = x,
    student = user?.role === "student",
    left = Math.max(0, g.min - paid),
    open = isOpen(g) && term?.id === g.termId;
  const [own, mine] = student
    ? await Promise.all([
        activeEnrollments(user.id).then((l) => l.some((e) => e.courseId === c.id)),
        pendingGroups(user.id).then((l) => l.find((y) => y.courseId === c.id)),
      ])
    : [false, undefined];
  const url = `${siteUrl()}/group/${g.code}`,
    waiting = mine?.code === g.code;
  return wrap(
    <>
      <h1 style={{ margin: 0 }}>
        مجموعة <Bd>{c.name}</Bd>
      </h1>
      <div className="card stackg">
        <div className="row">
          <span className="price">{sar(g.price)}</span>
          <span className="sm mut">للشخص{priceNow(c) > g.price && ` بدل ${sar(priceNow(c))}`}</span>
        </div>
        {g.activatedAt ? (
          <div className="alert ok">
            <Ic n="check" /> المجموعة متفعلة، والمادة تنفتح لك أول ما تدفع.
          </div>
        ) : (
          <div>
            <div className="gdots" role="img" aria-label={`دفع ${paid} من ${g.min}`}>
              {Array.from({ length: g.min }, (_, i) => (
                <span key={i} className={i < paid ? "on" : ""}>
                  {i < paid ? <Ic n="check" /> : i + 1}
                </span>
              ))}
            </div>
            <p style={{ margin: "8px 0 0" }}>
              <b>
                دفع {paid} من {g.min}.
              </b>{" "}
              {left > 0 && `باقي ${people(left)} وتنفتح المادة للكل.`}
            </p>
          </div>
        )}
        {own ? (
          <Link className="btn pri big" href={`/courses/${c.slug}`}>
            ادخل المادة
          </Link>
        ) : waiting ? (
          <div className="alert info">
            <Ic n="clock" />
            <span>وصلنا دفعك. نرسل لك إشعار أول ما تنفتح المادة.</span>
          </div>
        ) : mine ? (
          <div className="alert warn">
            أنت دافع في مجموعة ثانية لنفس المادة. <Link href={`/group/${mine.code}`}>افتحها</Link>
          </div>
        ) : !open ? (
          <>
            <div className="alert warn">
              <Ic n="lock" /> هذه المجموعة مقفلة وما تستقبل أحد جديد.
            </div>
            <Link className="btn" href={`/courses/${c.slug}`}>
              صفحة المادة
            </Link>
          </>
        ) : !user ? (
          <Link className="btn pri big" href={`/login?next=/group/${g.code}`}>
            سجّل دخولك وانضم
          </Link>
        ) : student ? (
          <>
            <GroupPay
              courseId={c.id}
              code={g.code}
              price={Math.min(g.price, priceNow(c))}
              mock={env.payment() === "mock"}
            />
            {!g.activatedAt && (
              <p className="sm mut" style={{ margin: 0 }}>
                المادة تنفتح لما يكتمل عدد اللي دفعوا، مو مباشرة بعد دفعك. إذا ما اكتملت المجموعة تواصل معنا
                ونرجع لك مبلغك.
              </p>
            )}
          </>
        ) : (
          <p className="mut" style={{ margin: 0 }}>
            حسابك إداري. تابع المجموعة من لوحة التحكم.
          </p>
        )}
        {term && (
          <p className="xs mut" style={{ margin: 0 }}>
            الصلاحية حتى {fdate(term.endsOn)}. كوبونات الخصم ما تنطبق على سعر المجموعة.
          </p>
        )}
      </div>
      {open && !g.activatedAt && (
        <div className="card stackg">
          <h2 style={{ fontSize: 18, margin: 0 }}>أرسل الرابط لمجموعتك</h2>
          <GroupShare url={url} course={c.name} price={g.price} />
        </div>
      )}
    </>,
  );
}
