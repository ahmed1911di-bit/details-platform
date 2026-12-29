import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db, notifications } from "@/db";
/** إشعار درس انحذف أو رجع مسودة: ما نعرضه، لأن رابطه يفتح «الصفحة غير موجودة» */
const alive = sql`(${notifications.link} not like '/lesson/%' or exists (
  select 1 from items i where i.status = 'published' and not item_off(i.id)
  and i.id::text = substring(${notifications.link} from '^/lesson/([0-9a-f-]{36})')))`;
export const notifsOf = (userId: string, limit: number) =>
  db
    .select()
    .from(notifications)
    .where(and(eq(notifications.userId, userId), alive))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
export const unreadOf = async (userId: string) =>
  (
    await db
      .select({ n: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt), alive))
  )[0].n;
