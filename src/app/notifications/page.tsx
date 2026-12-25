import { PageTop } from "@/components/pagetop";
import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { Seen } from "@/components/seen";
import { NotifRow } from "@/components/shell";
import { Empty, NeedLogin } from "@/components/ui";
import { db, notifications } from "@/db";
import { currentUser } from "@/lib/auth";
export const metadata: Metadata = { title: "الإشعارات", robots: { index: false } };
export default async function Page() {
  const u = await currentUser();
  if (!u) return <NeedLogin next="/notifications" />;
  const l = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, u.id))
    .orderBy(desc(notifications.createdAt))
    .limit(100);
  return (
    <>
      <PageTop art="bell" title="الإشعارات" />
      <section className="band">
        <div className="wrap stackg" style={{ maxWidth: 760 }}>
          {l.some((n) => !n.readAt) && <Seen what="notifs" />}
          {l.length ? (
            <div className="card" style={{ padding: 0, overflow: "hidden" }}>
              {l.map((n) => (
                <NotifRow
                  key={n.id}
                  n={{
                    id: n.id,
                    type: n.type,
                    text: n.text,
                    link: n.link,
                    read: !!n.readAt,
                    at: n.createdAt.toISOString(),
                  }}
                />
              ))}
            </div>
          ) : (
            <Empty>ما عندك إشعارات للحين.</Empty>
          )}
        </div>
      </section>
    </>
  );
}
