import { onSale, priceNow } from "@/lib/price";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CheckoutForm } from "@/components/checkout";
import { GroupOffer, Ready } from "@/components/course";
import { NotifyMe } from "@/components/waitlist";
import { CourseIcon } from "@/components/cover";
import { Bd, Lock } from "@/components/ui";
import { currentUser, isStaff } from "@/lib/auth";
import { activeEnrollments, courseBySlug, currentTerm, publicTree, readiness } from "@/lib/content";
import { env } from "@/lib/env";
import { fdate } from "@/lib/fmt";
import { pendingGroups } from "@/lib/groups";
export const metadata: Metadata = { title: "إتمام الشراء", robots: { index: false } };
export default async function Checkout({ params }: { params: Promise<{ slug: string }> }) {
  const [c, user, term] = await Promise.all([
    courseBySlug((await params).slug),
    currentUser(),
    currentTerm(),
  ]);
  if (!c || c.hidden) notFound();
  if (!user) redirect(`/login?next=/checkout/${c.slug}`);
  if (isStaff(user))
    return (
      <Lock icon="user" title="الشراء للطلاب">
        <p className="mut">حسابك إداري والمحتوى مفتوح لك.</p>
        <Link className="btn" href={`/courses/${c.slug}`}>
          افتح المادة
        </Link>
      </Lock>
    );
  const e = (await activeEnrollments(user.id)).find((x) => x.courseId === c.id);
  if (e)
    return (
      <Lock icon="check" title="أنت مشترك في هذه المادة">
        <p className="mut">صلاحيتك حتى {fdate(e.expiresOn)}.</p>
        <Link className="btn pri big" href={`/courses/${c.slug}`}>
          ادخل المادة
        </Link>
      </Lock>
    );
  const wait = (await pendingGroups(user.id)).find((x) => x.courseId === c.id);
  if (wait) redirect(`/group/${wait.code}`);
  const t = await publicTree(c),
    price = priceNow(c);
  if (readiness(t).soon)
    return (
      <Lock icon="clock" title={`${c.name} تتجهز`}>
        <p className="mut">ما نزل من دروسها شيء للحين، فالاشتراك مقفل.</p>
        <div className="row" style={{ justifyContent: "center" }}>
          <NotifyMe
            courseId={c.id}
            course={c.name}
            contact={user.phone ?? user.email ?? ""}
            cls="btn pri big"
          />
          <Link className="btn big" href={`/courses/${c.slug}`}>
            صفحة المادة
          </Link>
        </div>
      </Lock>
    );
  if (!term)
    return (
      <Lock icon="clock" title="التسجيل مقفل حاليًا">
        <p className="mut">يفتح التسجيل مع بداية الفصل الجاي. تقدر تشوف المحتوى المجاني الحين.</p>
        <Link className="btn" href={`/courses/${c.slug}`}>
          شاهد المجاني
        </Link>
      </Lock>
    );
  return (
    <section className="band">
      <div className="wrap" style={{ maxWidth: 900 }}>
        <h1>إتمام الشراء</h1>
        <div className="grid g2" style={{ alignItems: "start" }}>
          <div className="card stackg">
            <h2 style={{ fontSize: 18, margin: 0 }}>ملخص الطلب</h2>
            <div className="row">
              <CourseIcon c={c} />
              <div style={{ flex: 1 }}>
                <b>
                  <Bd>{c.name}</Bd>
                </b>{" "}
                · {c.nameAr}
                <div className="sm mut">
                  {term.name} · صلاحية حتى {fdate(term.endsOn)}
                </div>
              </div>
            </div>
            <CheckoutForm
              courseId={c.id}
              price={price}
              was={onSale(c) ? c.price : undefined}
              mock={env.payment() === "mock"}
            />
            <GroupOffer c={c} />
          </div>
          <div className="card stackg">
            <h2 style={{ fontSize: 18, margin: 0 }}>وش يصير بعدها؟</h2>
            <ol className="join">
              {price > 0 && (
                <li>
                  تنتقل لصفحة الدفع، وتختار: <b>مدى</b> أو{" "}
                  <bdi>
                    <b>Apple Pay</b>
                  </bdi>{" "}
                  أو <b>فيزا وماستركارد</b>.
                </li>
              )}
              <li>
                تنفتح لك المادة {price > 0 ? "أول ما يتأكد الدفع" : "على طول"}، وتلقى فاتورتك في «حسابي».
              </li>
              <li>صلاحيتك حتى {fdate(term.endsOn)}.</li>
            </ol>
            <Ready t={t} />
            <p className="sm mut" style={{ margin: 0 }}>
              <Link href="/legal/refund">سياسة الاسترجاع</Link>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
