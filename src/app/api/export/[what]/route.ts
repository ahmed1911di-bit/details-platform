import { and, asc, eq, isNull } from "drizzle-orm";
import { db, surveyQuestions, surveyResponses } from "@/db";
import { BULK_COLS } from "@/actions/content";
import { audit } from "@/lib/audit";
import { realUser } from "@/lib/auth";
import { courseBySlug } from "@/lib/content";
import { count, dayOf, today } from "@/lib/fmt";
import { can, type Perm } from "@/lib/perms";
import { salesBook, studentsBook } from "@/lib/reports";
import { quizTemplate } from "@/lib/quiz-import";
import { writeBook, writeCsv, writeXlsx } from "@/lib/xlsx";

const file = (body: Uint8Array | string, name: string, type: string) =>
  new Response(body as BodyInit, {
    headers: {
      "content-type": type,
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export async function GET(req: Request, { params }: { params: Promise<{ what: string }> }) {
  const { what } = await params,
    u = await realUser(),
    q = new URL(req.url).searchParams;
  const perm = (
    {
      sales: "sales",
      students: "reports",
      survey: "surveys",
      "bulk-template": "bulk",
      "quiz-template": "quizzes",
      "bank-template": "bank",
    } as Record<string, Perm>
  )[what];
  if (!perm) return new Response(null, { status: 404 });
  if (!u) return Response.json({ error: "سجّل دخولك أولًا" }, { status: 401 });
  if (!can(u, perm)) return Response.json({ error: "ما عندك صلاحية لهذا الإجراء" }, { status: 403 });
  if (what === "bulk-template")
    return file(
      writeXlsx(
        "المحتوى",
        [...BULK_COLS],
        [
          [
            "Java 2",
            "Chapter 1",
            "شرح التشابتر",
            1,
            "Chapter 1 (Part 1) | Defining Classes",
            "CH1_P1.mp4",
            "00:00 مقدمة; 09:40 Ex1",
            "مجاني",
          ],
        ],
        [12, 26, 18, 10, 44, 26, 34, 14],
      ),
      "details-bulk-template.xlsx",
      XLSX,
    );
  if (what === "bank-template")
    return file(writeBook(quizTemplate(true)), "details-bank-template.xlsx", XLSX);
  if (what === "quiz-template") return file(writeBook(quizTemplate()), "details-quiz-template.xlsx", XLSX);
  if (what === "sales" || what === "students") {
    const id = q.get("course") ?? "",
      b =
        what === "sales"
          ? await salesBook({
              course: id,
              term: q.get("term") ?? "",
              coupon: q.get("coupon") ?? "",
              marketer: q.get("marketer") ?? "",
              kind: q.get("kind") ?? "",
            })
          : await studentsBook(/^[0-9a-f-]{36}$/.test(id) ? id : undefined);
    await audit(
      u,
      what === "sales" ? "صدّر تقرير المبيعات" : "صدّر تقرير الطلاب",
      what === "sales"
        ? count(b.n, "عملية واحدة", "عمليتان", "عمليات", "عملية")
        : count(b.n, "اشتراك واحد", "اشتراكان", "اشتراكات", "اشتراكًا"),
    );
    return file(writeBook(b.sheets), `details-${what}-${today()}.xlsx`, XLSX);
  }
  const c = await courseBySlug(q.get("course") ?? "");
  if (!c) return new Response(null, { status: 404 });
  const [qs, rs] = await Promise.all([
    db
      .select()
      .from(surveyQuestions)
      .where(and(eq(surveyQuestions.courseId, c.id), isNull(surveyQuestions.deletedAt)))
      .orderBy(asc(surveyQuestions.position)),
    db
      .select()
      .from(surveyResponses)
      .where(eq(surveyResponses.courseId, c.id))
      .orderBy(asc(surveyResponses.createdAt)),
  ]);
  return file(
    writeCsv([
      ["التاريخ", ...qs.map((x) => x.prompt)],
      ...rs.map((r) => [dayOf(r.createdAt), ...qs.map((x) => r.answers[x.id] ?? "")]),
    ]),
    `details-survey-${c.slug}-${today()}.csv`,
    "text/csv; charset=utf-8",
  );
}
