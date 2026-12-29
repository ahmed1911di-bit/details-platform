import Link from "next/link";
import { sql } from "drizzle-orm";
import { CourseForm, CourseNew, type CourseLite } from "@/components/admin/course-form";
import { Do, Pop } from "@/components/admin/forms";
import { Denied, guard, Title } from "@/components/admin/guard";
import { ContentTree } from "@/components/admin/tree";
import { CourseArt, coverOf } from "@/components/cover";
import { CheerShow } from "@/components/cheer";
import { PreviewBtn } from "@/components/preview";
import { Bd, Ic } from "@/components/ui";
import { db } from "@/db";
import { coursesWithHidden, loadTree, type Course } from "@/lib/content";
import { elements, num, sar, today } from "@/lib/fmt";
import { library } from "@/lib/library";
import { can } from "@/lib/perms";
import { getSettings } from "@/lib/settings";
export const metadata = { title: "المواد والمحتوى" };
const lite = (c: Course): CourseLite => ({
  id: c.id,
  name: c.name,
  nameAr: c.nameAr,
  code: c.code,
  description: c.description,
  price: c.price,
  groupUrl: c.groupUrl,
  alertsUrl: c.alertsUrl,
  introMediaId: c.introMediaId,
  groupPrice: c.groupPrice,
  groupMin: c.groupMin,
  salePrice: c.salePrice,
  saleUntil: c.saleUntil,
});
export default async function Page({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  const u = await guard("content");
  if (!u) return <Denied />;
  const [{ course }, cs, st, lib] = await Promise.all([
      searchParams,
      coursesWithHidden(),
      getSettings(),
      library(),
    ]),
    c = cs.find((x) => x.slug === course),
    boss = can(u, "settings"),
    assets = lib.map(({ createdAt: _a, error: _e, ...a }) => a);
  const edit = (x: Course, cls = "btn") =>
    boss && (
      <Pop
        cls={cls}
        icon="edit"
        label="الاسم والسعر والتفاصيل"
        title={
          <>
            تفاصيل <Bd>{x.name}</Bd>
          </>
        }
      >
        <CourseForm c={lite(x)} assets={assets} />
      </Pop>
    );
  if (!c) {
    const [trees, subs] = await Promise.all([
      Promise.all(cs.map((x) => loadTree(x, { drafts: true }))),
      db.execute<{ id: string; n: number }>(
        sql`select course_id as id, count(*)::int as n from enrollments where revoked_at is null and expires_on >= ${today()} group by 1`,
      ),
    ]);
    const card = (x: Course, k: number) => {
      const t = trees[k],
        live = t.items.filter((i) => i.live && !i.off).length,
        off = t.items.filter((i) => i.off).length,
        draft = t.items.filter((i) => i.status === "draft").length,
        n = subs.find((s) => s.id === x.id)?.n ?? 0;
      return (
        <article className="card ccard adc" key={x.id}>
          <Link
            href={`/admin/content?course=${x.slug}`}
            className={`cover cv${coverOf(x)}`}
            aria-label={`إدارة محتوى ${x.name}`}
          >
            <div>
              <h3>
                <Bd>{x.name}</Bd>
              </h3>
              <span>
                <bdi>{x.code}</bdi>
              </span>
            </div>
            <CourseArt k={coverOf(x)} />
          </Link>
          <div className="row">
            {x.hidden && <span className="chip warn">مخفية</span>}
            <span className="chip ok">{live} منشور</span>
            {draft > 0 && <span className="chip">{draft} مسودة</span>}
            {off > 0 && <span className="chip warn">{off} مخفي</span>}
            <span className="chip">{num(n)} مشترك</span>
          </div>
          <div className="row" style={{ alignItems: "baseline" }}>
            <b style={{ fontSize: 20 }}>{sar(x.salePrice ?? x.price)}</b>
            {x.groupPrice && <span className="sm mut">والمجموعة {sar(x.groupPrice)} للشخص</span>}
          </div>
          <span style={{ flex: 1 }} />
          <Link className="btn pri" href={`/admin/content?course=${x.slug}`}>
            <Ic n="layers" /> إدارة المحتوى
          </Link>
          {edit(x)}
        </article>
      );
    };
    return (
      <>
        <Title t="المواد والمحتوى" sub="اختر المادة عشان تدير دروسها، أو عدّل اسمها وسعرها.">
          {boss && (
            <Pop label="مادة جديدة" title="مادة جديدة">
              <CourseNew />
            </Pop>
          )}
        </Title>
        <div className="grid g3">{cs.map(card)}</div>
      </>
    );
  }
  const t = await loadTree(c, { drafts: true }),
    chaps = t.sections.filter((s) => s.kind === "chapter"),
    short = (s: string) => s.split("|")[0].trim();
  return (
    <>
      <nav className="crumbs">
        <Link href="/admin/content">المواد</Link>
        <span>›</span>
        <span>
          <Bd>{c.name}</Bd>
        </span>
      </nav>
      <Title t={c.name} sub={`${elements(t.items.length)} في المادة. افتح القسم عشان تشوف دروسه.`}>
        <PreviewBtn to={`/courses/${c.slug}`}>معاينة كطالب</PreviewBtn>
        {chaps.length > 0 && (
          <CheerShow
            title={short(chaps[0].title)}
            more={false}
            chapters={{ done: 1, all: chaps.length }}
            bank={`/exams/${c.slug}`}
            next={chaps[1] && { href: `/courses/${c.slug}`, title: short(chaps[1].title) }}
          />
        )}
        {edit(c)}
      </Title>
      {c.hidden && !c.clonedFrom && (
        <div className="alert warn">
          <span style={{ flex: "1 1 220px" }}>المادة مخفية. اللي مشتركين فيها من قبل بس يشوفونها.</span>
          {boss && (
            <>
              <Do
                name="courseShow"
                input={{ id: c.id, hidden: false }}
                ok="صارت المادة ظاهرة للطلاب"
                cls="btn pri"
                confirm={{ t: "إظهار المادة", m: "تطلع في الموقع ويقدر الطلاب يشترون فيها." }}
              >
                إظهار للطلاب
              </Do>
              <Do
                name="courseDelete"
                input={{ id: c.id }}
                ok="انحذفت المادة"
                cls="btn danger"
                confirm={{ t: "حذف المادة", m: `تنحذف ${c.name} وكل دروسها. الملفات تبقى في المكتبة.` }}
              >
                حذف
              </Do>
            </>
          )}
        </div>
      )}
      <ContentTree
        key={c.id}
        course={{ id: c.id, slug: c.slug, name: c.name, hidden: c.hidden, clone: !!c.clonedFrom }}
        template={st.folderTemplate}
        assets={assets}
        sections={t.sections.map((s) => ({
          id: s.id,
          kind: s.kind,
          title: s.title,
          hidden: s.hidden,
          folders: s.folders.map((f) => ({
            id: f.id,
            name: f.name,
            parentId: f.parentId,
            hidden: f.hidden,
          })),
          items: [
            ...s.dividers.map((d) => ({ d, i: null, p: d.position - 0.5 })),
            ...s.items.map((i) => ({ d: null, i, p: i.position })),
          ]
            .sort((a, b) => a.p - b.p)
            .map(({ d, i }) =>
              d
                ? {
                    id: d.id,
                    type: "text" as const,
                    title: d.title,
                    status: "published" as const,
                    publishOn: null,
                    isFree: false,
                    folderId: d.folderId,
                    javaCount: 0,
                    media: null,
                    hidden: false,
                    dvd: true,
                  }
                : {
                    id: i.id,
                    type: i.type,
                    title: i.title,
                    status: i.status,
                    publishOn: i.publishOn,
                    isFree: i.isFree,
                    folderId: s.folders.some((f) => f.id === i.folderId) ? i.folderId : null,
                    javaCount: i.javaCount,
                    hidden: i.hidden,
                    media: lib.find((m) => m.id === i.mediaId)?.status ?? null,
                  },
            ),
        }))}
      />
      {!c.hidden && boss && (
        <div className="row">
          <span className="sp" />
          <Do
            name="courseShow"
            input={{ id: c.id, hidden: true }}
            ok="انخفت المادة"
            cls="btn"
            confirm={{
              t: "إخفاء المادة",
              m: "ما تطلع للزوار ولا يقدر أحد يشتري فيها. المشتركين الحاليين يكملون عليها عادي.",
            }}
          >
            إخفاء المادة عن الطلاب
          </Do>
        </div>
      )}
    </>
  );
}
