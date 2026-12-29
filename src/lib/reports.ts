/** أرقام التقارير. كلها عن الطلاب فقط: تجربة الإدارة ما تنحسب */
import { desc, sql } from "drizzle-orm";
import { db, marketers } from "@/db";
import { fdate, fdatetime, today } from "./fmt";
import { salesRows, type SalesFilter } from "./sales";
import type { SheetData } from "./xlsx";

export type SaleRow = Awaited<ReturnType<typeof salesRows>>[number];
const sum = (l: SaleRow[]) => l.reduce((a, x) => a + x.o.total, 0);
/** ملخص المبيعات: كل رقم من نفس القائمة عشان ما تختلف */
export function salesSummary(l: SaleRow[]) {
  const paid = l.filter((x) => x.o.status === "paid"),
    single = paid.filter((x) => !x.o.groupId),
    group = paid.filter((x) => x.o.groupId),
    back = l.filter((x) => x.o.status === "refunded");
  const by = (key: (x: SaleRow) => string) =>
    [...Map.groupBy(paid, key)]
      .map(([name, v]) => ({
        name,
        n: v.length,
        single: v.filter((x) => !x.o.groupId).length,
        group: v.filter((x) => x.o.groupId).length,
        sum: sum(v),
      }))
      .sort((a, b) => b.sum - a.sum);
  return {
    n: paid.length,
    sum: sum(paid),
    single: { n: single.length, sum: sum(single) },
    group: { n: group.length, sum: sum(group), groups: new Set(group.map((x) => x.o.groupId)).size },
    back: { n: back.length, sum: sum(back) },
    discount: paid.reduce((a, x) => a + x.o.discount, 0),
    courses: by((x) => x.course),
    terms: by((x) => x.term),
  };
}

export type StudentRow = {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  course: string;
  course_id: string;
  source: "single" | "group" | "grant";
  paid: number;
  since: string;
  until: string;
  live: boolean;
  total: number;
  done: number;
  secs: number;
  quizzes: number;
  avg: number | null;
  seen: string | null;
  mistakes: number;
};
/** كل اشتراك مع نشاط صاحبه: الإنجاز، والمشاهدة، والاختبارات، وآخر دخول */
export const studentRows = (course?: string) =>
  db.execute<StudentRow>(sql`
  with live as (select id, course_id from items where not item_off(id) and (status = 'published' or (status = 'scheduled' and publish_on <= ${today()})))
  select u.id, u.name, u.phone, u.email, c.name as course, c.id as course_id,
    case when e.source = 'grant' then 'grant' when o.group_id is not null then 'group' else 'single' end as source, coalesce(o.total, 0) as paid,
    e.created_at as since, e.expires_on::text as until, e.expires_on >= ${today()} as live,
    (select count(*)::int from live l where l.course_id = c.id) as total,
    (select count(*)::int from progress p join live l on l.id = p.item_id where l.course_id = c.id and p.user_id = u.id and p.completed_at is not null) as done,
    (select coalesce(sum(w.seconds), 0)::int from watch_days w join items i on i.id = w.item_id where w.user_id = u.id and i.course_id = c.id) as secs,
    (select count(distinct a.item_id)::int from attempts a join items i on i.id = a.item_id where a.user_id = u.id and i.course_id = c.id and a.submitted_at is not null) as quizzes,
    (select round(100.0 * sum(a.score) / nullif(sum(a.total), 0))::int from attempts a join items i on i.id = a.item_id where a.user_id = u.id and i.course_id = c.id and a.submitted_at is not null) as avg,
    (select count(*)::int from mistakes m join questions q on q.id = m.question_id join items i on i.id = q.item_id where m.user_id = u.id and i.course_id = c.id and m.resolved_at is null) as mistakes,
    u.last_seen_at as seen
  from enrollments e join users u on u.id = e.user_id and u.role = 'student' and u.deleted_at is null join courses c on c.id = e.course_id left join orders o on o.id = e.order_id
  where e.revoked_at is null ${course ? sql`and c.id = ${course}` : sql``} order by u.last_seen_at desc nulls last, u.created_at desc`);
export const pct = (r: { done: number; total: number }) =>
  r.total ? Math.floor((r.done / r.total) * 100) : 0;
export const SOURCE = { single: "فردي", group: "مجموعة", grant: "منحة" } as const;
const DAY = 864e5;
/** نشط: دخل آخر 7 أيام. غايب: أكثر من 14 يوم. ما بدأ: ما خلّص ولا درس */
export const STATES = { active: "نشط آخر أسبوع", quiet: "غايب من أسبوعين", none: "ما خلّص ولا درس" } as const;
export const inState = (r: StudentRow, s: string) => {
  const d = r.seen ? (Date.now() - new Date(r.seen).getTime()) / DAY : 1e9;
  return s === "active" ? d <= 7 : s === "quiet" ? d > 14 : s === "none" ? !r.done : true;
};

export const marketerRows = async () => {
  const [l, orders] = await Promise.all([
    db.select().from(marketers).orderBy(desc(marketers.createdAt)),
    db.execute<{ m: string; code: string; active: boolean; n: number; sum: number; off: number }>(
      sql`select k.marketer_id as m, k.code, k.active and k.expires_on >= ${today()} as active, count(o.id)::int as n, coalesce(sum(o.total), 0)::int as sum, coalesce(sum(o.discount), 0)::int as off
        from coupons k
        left join orders o on o.coupon_id = k.id and o.status = 'paid'
        where k.marketer_id is not null
        group by k.id
        order by k.created_at desc`,
    ),
  ]);
  return l.map((m) => {
    const codes = orders.filter((x) => x.m === m.id),
      total = codes.reduce((a, x) => a + x.sum, 0);
    return {
      ...m,
      codes,
      n: codes.reduce((a, x) => a + x.n, 0),
      sum: total,
      off: codes.reduce((a, x) => a + x.off, 0),
      due: Math.round((total * m.rate) / 100),
    };
  });
};

const r2 = (h: number) => Math.round(h) / 100;
/** ملف المبيعات المفصّل */
export async function salesBook(f: SalesFilter): Promise<{ sheets: SheetData[]; n: number }> {
  const [l, ms] = await Promise.all([salesRows(f), marketerRows()]),
    s = salesSummary(l),
    paid = l.filter((x) => x.o.status === "paid");
  const groups = await db.execute<{
    id: string;
    code: string;
    owner: string | null;
    min: number;
    price: number;
    at: string | null;
    created: string;
  }>(
    sql`select g.id, g.code, u.name as owner, g.min, g.price, g.activated_at as at, g.created_at as created from groups g join users u on u.id = g.owner_id`,
  );
  const gs = [
    ...Map.groupBy(
      l.filter((x) => x.o.groupId),
      (x) => x.o.groupId!,
    ),
  ]
    .map(([id, v]) => ({ g: groups.find((g) => g.id === id)!, v }))
    .filter((x) => x.g);
  const head = ["", "عدد الاشتراكات", "المبلغ (ريال)"],
    rows: (string | number)[][] = [
      ["إجمالي المبيعات", s.n, r2(s.sum)],
      ["اشتراكات فردية", s.single.n, r2(s.single.sum)],
      [`اشتراكات عن طريق مجموعات (${s.group.groups} مجموعة)`, s.group.n, r2(s.group.sum)],
      ["مبالغ مستردة", s.back.n, r2(s.back.sum)],
      ["مجموع الخصومات اللي عطيناها", paid.filter((x) => x.o.discount).length, r2(s.discount)],
      ["متوسط الاشتراك", "", s.n ? r2(s.sum / s.n) : 0],
      ["", "", ""],
      ["تاريخ التقرير", fdatetime(new Date()), ""],
    ];
  return {
    n: l.length,
    sheets: [
      { name: "الملخص", head, rows, widths: [44, 22, 20], strong: [0] },
      {
        name: "كل المبيعات",
        widths: [12, 14, 22, 15, 28, 12, 22, 13, 14, 14, 18, 16, 11, 11, 11, 11],
        head: [
          "رقم الفاتورة",
          "التاريخ",
          "الطالب",
          "الجوال",
          "البريد",
          "المادة",
          "الفصل",
          "نوع الاشتراك",
          "رمز المجموعة",
          "الكوبون",
          "المسوّق",
          "طريقة الدفع",
          "السعر",
          "الخصم",
          "المدفوع",
          "الحالة",
        ],
        rows: l.map((x) => [
          x.o.number,
          fdate(x.o.paidAt!),
          x.student ?? "حساب محذوف",
          x.phone ?? "",
          x.email ?? "",
          x.course,
          x.term,
          x.o.groupId ? "مجموعة" : "فردي",
          x.o.groupId ? (groups.find((g) => g.id === x.o.groupId)?.code ?? "") : "",
          x.coupon ?? "",
          x.marketer ?? "",
          x.o.method,
          r2(x.o.price),
          r2(x.o.discount),
          r2(x.o.total),
          x.o.status === "paid" ? "مدفوع" : "مسترد",
        ]),
      },
      {
        name: "حسب المادة",
        head: ["المادة", "الاشتراكات", "فردي", "مجموعات", "المبلغ (ريال)"],
        widths: [22, 14, 12, 12, 18],
        rows: [
          ...s.courses.map((x) => [x.name, x.n, x.single, x.group, r2(x.sum)]),
          ["المجموع", s.n, s.single.n, s.group.n, r2(s.sum)],
        ],
        strong: [s.courses.length],
      },
      {
        name: "حسب الفصل",
        head: ["الفصل", "الاشتراكات", "فردي", "مجموعات", "المبلغ (ريال)"],
        widths: [26, 14, 12, 12, 18],
        rows: s.terms.map((x) => [x.name, x.n, x.single, x.group, r2(x.sum)]),
      },
      {
        name: "المجموعات",
        head: [
          "رمز المجموعة",
          "المادة",
          "صاحب المجموعة",
          "عدد اللي دفعوا",
          "العدد المطلوب",
          "سعر الشخص",
          "المبلغ (ريال)",
          "الحالة",
          "الأعضاء",
        ],
        widths: [15, 14, 22, 14, 14, 12, 14, 18, 60],
        rows: gs.map(({ g, v }) => {
          const p = v.filter((x) => x.o.status === "paid");
          return [
            g.code,
            v[0].course,
            g.owner ?? "",
            p.length,
            g.min,
            r2(g.price),
            r2(sum(p)),
            g.at ? "متفعلة" : "تنتظر اكتمال العدد",
            p.map((x) => x.student ?? x.phone ?? "").join("، "),
          ];
        }),
      },
      {
        name: "المسوّقون",
        head: [
          "المسوّق",
          "التواصل",
          "الكوبونات",
          "عدد البيعات",
          "مبيعاته (ريال)",
          "الخصومات (ريال)",
          "العمولة %",
          "المستحق له (ريال)",
        ],
        widths: [22, 20, 26, 13, 15, 15, 12, 18],
        rows: ms.map((m) => [
          m.name,
          m.contact,
          m.codes.map((c) => c.code).join("، "),
          m.n,
          r2(m.sum),
          r2(m.off),
          m.rate,
          r2(m.due),
        ]),
      },
    ],
  };
}
/** ملف الطلاب المفصّل */
export async function studentsBook(course?: string): Promise<{ sheets: SheetData[]; n: number }> {
  const l = await studentRows(course),
    live = l.filter((x) => x.live),
    n = (f: (x: StudentRow) => boolean) => live.filter(f).length;
  return {
    n: l.length,
    sheets: [
      {
        name: "الملخص",
        head: ["", "العدد"],
        widths: [40, 14],
        strong: [0],
        rows: [
          ["اشتراكات سارية", live.length],
          ["فردي", n((x) => x.source === "single")],
          ["عن طريق مجموعة", n((x) => x.source === "group")],
          ["منحة منك", n((x) => x.source === "grant")],
          [STATES.active, n((x) => inState(x, "active"))],
          [STATES.quiet, n((x) => inState(x, "quiet"))],
          [STATES.none, n((x) => inState(x, "none"))],
          [
            "متوسط الإنجاز %",
            live.length ? Math.round(live.reduce((a, x) => a + pct(x), 0) / live.length) : 0,
          ],
        ],
      },
      {
        name: "الطلاب",
        head: [
          "الطالب",
          "الجوال",
          "البريد",
          "المادة",
          "نوع الاشتراك",
          "المدفوع (ريال)",
          "اشترك في",
          "ينتهي",
          "ساري؟",
          "الإنجاز %",
          "دروس خلّصها",
          "كل الدروس",
          "ساعات المشاهدة",
          "اختبارات حلّها",
          "متوسط درجاته %",
          "أخطاء ما راجعها",
          "آخر دخول",
        ],
        widths: [22, 15, 28, 12, 13, 14, 18, 18, 9, 11, 13, 12, 15, 14, 16, 16, 24],
        rows: l.map((x) => [
          x.name ?? "",
          x.phone ?? "",
          x.email ?? "",
          x.course,
          SOURCE[x.source],
          r2(x.paid),
          fdate(new Date(x.since)),
          fdate(x.until),
          x.live ? "نعم" : "لا",
          pct(x),
          x.done,
          x.total,
          Math.round((x.secs / 3600) * 10) / 10,
          x.quizzes,
          x.avg ?? "",
          x.mistakes,
          x.seen ? fdatetime(new Date(x.seen)) : "ما دخل",
        ]),
      },
    ],
  };
}
