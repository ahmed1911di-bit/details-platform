import { sql } from "drizzle-orm";
import { db } from "@/db";
import { ApiError } from "./api";

/** عدّاد بنافذة زمنية ثابتة محفوظ في قاعدة البيانات، فيشتغل مع أكثر من سيرفر */
export async function hit(key: string, max: number, windowSec: number) {
  const [r] = await db.execute<{ count: number; left: number }>(sql`
    insert into rate_limits(key, count, reset_at) values (${key}, 1, now() + make_interval(secs => ${windowSec}))
    on conflict (key) do update set
      count = case when rate_limits.reset_at < now() then 1 else rate_limits.count + 1 end,
      reset_at = case when rate_limits.reset_at < now() then excluded.reset_at else rate_limits.reset_at end
    returning count, ceil(extract(epoch from reset_at - now()))::int as left`);
  return { ok: r.count <= max, left: r.left };
}
export async function limit(
  key: string,
  max: number,
  windowSec: number,
  msg = "محاولات كثيرة. انتظر شوي وحاول مرة ثانية.",
) {
  const r = await hit(key, max, windowSec);
  if (!r.ok) throw new ApiError(429, msg);
}
