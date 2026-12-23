import { Denied, guard, Title } from "@/components/admin/guard";
import { ContentTree } from "@/components/admin/tree";
import { Bd } from "@/components/ui";
import { coursesWithHidden, loadTree } from "@/lib/content";
import { library } from "@/lib/library";
import { getSettings } from "@/lib/settings";
import Link from "next/link";
export const metadata = { title: "المحتوى" };
export default async function Page({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  if (!(await guard("content"))) return <Denied />;
  const [{ course }, cs, st] = await Promise.all([searchParams, coursesWithHidden(), getSettings()]), c = cs.find((x) => x.slug === course) ?? cs[0];
  if (!c) return <p>شغّل npm run db:setup أولًا.</p>;
  const [t, lib] = await Promise.all([loadTree(c, { drafts: true }), library()]);
  return (
    <><Title t="المحتوى" sub="اسحب من المقبض لإعادة الترتيب، أو اسحب العنصر على مجلد لنقله. في الجوال استخدم الأسهم وقائمة النقل." />
      <div className="tabs">{cs.map((x) => <Link key={x.id} className={x.id === c.id ? "on" : ""} href={`/admin/content?course=${x.slug}`}><Bd>{x.name}</Bd></Link>)}</div>
      <ContentTree key={c.id} course={{ id: c.id, slug: c.slug, name: c.name, hidden: c.hidden, clone: !!c.clonedFrom }} template={st.folderTemplate} assets={lib.map(({ createdAt: _a, error: _e, ...a }) => a)}
        sections={t.sections.map((s) => ({ id: s.id, kind: s.kind, title: s.title, folders: s.folders.map((f) => ({ id: f.id, name: f.name })), items: s.items.map((i) => ({ id: i.id, type: i.type, title: i.title, status: i.status, publishOn: i.publishOn, isFree: i.isFree, folderId: s.folders.some((f) => f.id === i.folderId) ? i.folderId : null, javaCount: i.javaCount, media: lib.find((m) => m.id === i.mediaId)?.status ?? null })) }))} /></>
  );
}
