import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BankResult, BankRun } from "@/components/bank";
import { NeedLogin } from "@/components/ui";
import { finishRun, gradeRest, halfDone, late, lessonsAt, myRun, runView } from "@/lib/bank";
import { currentUser } from "@/lib/auth";
import { courseBySlug } from "@/lib/content";

export const metadata: Metadata = { title: "حل الأسئلة", robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params,
    [c, user] = await Promise.all([courseBySlug(slug), currentUser()]);
  if (!c || !/^[0-9a-f-]{36}$/.test(id)) notFound();
  if (!user) return <NeedLogin next={`/exams/${slug}/run/${id}`} />;
  // ابتدأ اختبار ثاني من جهاز آخر: هذا انحذف
  let r = await myRun(user.id, id).catch(() => null);
  if (!r || r.courseId !== c.id) redirect(`/exams/${slug}`);
  if (late(r) || halfDone(r)) {
    await (r.doneAt ? gradeRest(r) : finishRun(r));
    r = await myRun(user.id, id);
  }
  const items = await runView(r),
    [k, v] = r.key.split(":"),
    base = `/exams/${c.slug}`,
    back =
      k === "ch"
        ? `${base}/start?ch=${v}`
        : k === "mis"
          ? "/mistakes"
          : k === "exam"
            ? `${base}/start?exam=${v}`
            : k === "bad" || k === "saved"
              ? `${base}?t=bad`
              : k === "again"
                ? base
                : k === "mix"
                  ? `${base}?t=mix`
                  : `${base}/start?mode=${k}`;
  if (!items.length) redirect(base);
  // كل الأسئلة من تشابتر واحد: الرجوع لشرحه على طول
  const chs = new Set(items.map((x) => x.chapter)),
    course = await lessonsAt(c, chs.size === 1 ? [...chs][0] : null);
  const p = { id: r.id, slug: c.slug, title: r.title, secs: r.secs, items, ans: r.ans, back, course };
  return r.doneAt ? (
    <section className="band">
      <BankResult key="done" {...p} minutes={Math.max(1, Math.round((+r.doneAt - +r.startedAt) / 60e3))} />
    </section>
  ) : (
    <BankRun
      key="run"
      {...p}
      at={r.at}
      leftMs={r.limitSec ? Math.max(0, +r.startedAt + r.limitSec * 1000 - Date.now()) : null}
    />
  );
}
