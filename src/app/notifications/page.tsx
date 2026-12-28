import { PageTop } from "@/components/pagetop";
import type { Metadata } from "next";
import { Seen } from "@/components/seen";
import { NotifList } from "@/components/notif-list";
import { Empty, NeedLogin } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { notifsOf } from "@/lib/notifs";
export const metadata: Metadata = { title: "الإشعارات", robots: { index: false } };
export default async function Page() {
  const u = await currentUser();
  if (!u) return <NeedLogin next="/notifications" />;
  const l = await notifsOf(u.id, 100);
  return (
    <>
      <PageTop art="bell" title="الإشعارات" />
      <section className="band">
        <div className="wrap stackg" style={{ maxWidth: 760 }}>
          {l.some((n) => !n.readAt) && <Seen what="notifs" />}
          {l.length ? (
            <NotifList
              list={l.map((n) => ({
                id: n.id,
                type: n.type,
                text: n.text,
                link: n.link,
                read: !!n.readAt,
                at: n.createdAt.toISOString(),
              }))}
            />
          ) : (
            <Empty>ما عندك إشعارات للحين.</Empty>
          )}
        </div>
      </section>
    </>
  );
}
