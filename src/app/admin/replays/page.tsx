import { TabLinks } from "@/components/tabs";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { Denied, guard, Title } from "@/components/admin/guard";
import { Bd, Empty, Ic } from "@/components/ui";
import { db } from "@/db";
import { allCourses } from "@/lib/content";
import { clock, count } from "@/lib/fmt";
export const metadata = { title: "أكثر المقاطع إعادة" };
const B = 10;
export default async function Page({ searchParams }: { searchParams: Promise<{ course?: string }> }) {
  if (!(await guard("replays"))) return <Denied />;
  const [{ course }, cs] = await Promise.all([searchParams, allCourses()]),
    c = cs.find((x) => x.slug === course) ?? cs[0];
  const rows = await db.execute<{
    id: string;
    title: string;
    dur: number;
    b: number[];
    n: number[];
    total: number;
  }>(
    sql`select i.id, i.title, m.duration_sec as dur, array_agg(r.bucket
      order by r.bucket) as b, array_agg(r.count
      order by r.bucket) as n, sum(r.count)::int as total
      from replay_events r
      join items i on i.id = r.item_id
      join media_assets m on m.id = i.media_id
      where i.course_id = ${c.id}
      group by 1, 2, 3
      order by max(r.count) desc, total desc
      limit 30`,
  );
  const times = (n: number) => count(n, "مرة", "مرتين", "مرات", "مرة");
  return (
    <>
      <Title
        t="أكثر المقاطع إعادة"
        sub="كل شريط يمثل الفيديو من بدايته لنهايته. الأغمق هو الجزء اللي رجع له الطلاب أكثر، وغالبًا يحتاج توضيح. الأرقام مجمّعة وما ترتبط بأي طالب."
      />
      <TabLinks
        list={cs.map((x) => ({ href: `/admin/replays?course=${x.slug}`, label: x.name, on: x.id === c.id }))}
      />
      {rows.map((r, k) => {
        const len = Math.max(1, Math.ceil(r.dur / B)),
          g = Math.max(1, Math.ceil(len / 120)),
          bars = Array(Math.ceil(len / g)).fill(0) as number[];
        r.b.forEach((b, i) => {
          const j = Math.floor(b / g);
          if (j < bars.length) bars[j] += r.n[i];
        });
        const mx = Math.max(...bars, 1),
          at = bars.indexOf(mx) * g * B,
          end = Math.min(r.dur, at + g * B);
        return (
          <div className="card" key={r.id}>
            <div className="row" style={{ marginBottom: 8 }}>
              <b className="mut">{k + 1}</b>
              <b style={{ flex: 1 }}>
                <Bd>{r.title}</Bd>
              </b>
            </div>
            <div
              className="heat"
              dir="ltr"
              role="img"
              aria-label={`أكثر جزء انعاد من ${clock(at)} إلى ${clock(end)}`}
            >
              {bars.map((v, i) => (
                <i key={i} style={{ opacity: 0.1 + 0.9 * (v / mx) }} title={`${clock(i * g * B)}: ${v}`} />
              ))}
            </div>
            <div className="row xs mut" dir="ltr" style={{ justifyContent: "space-between", marginTop: 4 }}>
              <span>00:00</span>
              <span>{clock(r.dur)}</span>
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <span className="sm">
                أكثر جزء انعاد:{" "}
                <bdi className="mono" dir="ltr">
                  {clock(at)}–{clock(end)}
                </bdi>{" "}
                ({times(mx)})
              </span>
              <span className="sp" />
              <Link className="btn" href={`/lesson/${r.id}?t=${at}`}>
                <Ic n="play" /> افتح عند هذا الجزء
              </Link>
            </div>
          </div>
        );
      })}
      {!rows.length && <Empty>ما فيه إعادات مسجلة للحين. تتجمع لما يرجع الطلاب للخلف في الفيديوهات.</Empty>}
    </>
  );
}
