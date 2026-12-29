import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Denied, guard, Title } from "@/components/admin/guard";
import { HiddenChip, HideBtn } from "@/components/admin/hide";
import { ItemEditor } from "@/components/admin/item";
import { PreviewBtn } from "@/components/preview";
import { Bd } from "@/components/ui";
import { bankExams, db, items, pastExams } from "@/db";
import { examSize } from "@/lib/bank";
import { courseById, getItem, lessonExtras } from "@/lib/content";
import { clock } from "@/lib/fmt";
import { library } from "@/lib/library";
export const metadata = { title: "تعديل عنصر" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!(await guard("content"))) return <Denied />;
  const i = await getItem((await params).id);
  if (!i) notFound();
  const [c, x, lib, codes, solves] = await Promise.all([
    courseById(i.courseId),
    lessonExtras(i),
    library(),
    db
      .select({ id: items.id, title: items.title })
      .from(items)
      .where(and(eq(items.courseId, i.courseId), eq(items.type, "code")))
      .orderBy(asc(items.position)),
    i.type === "exam"
      ? db
          .select({ x: bankExams, on: items.title })
          .from(bankExams)
          .leftJoin(pastExams, eq(pastExams.bankExamId, bankExams.id))
          .leftJoin(items, eq(items.id, pastExams.itemId))
          .where(eq(bankExams.courseId, i.courseId))
          .orderBy(asc(bankExams.position))
      : [],
  ]);
  return (
    <>
      <nav className="crumbs">
        <Link href={`/admin/content?course=${c!.slug}`}>
          المحتوى › <Bd>{c!.name}</Bd>
        </Link>
      </nav>
      <Title t="تعديل عنصر">
        {i.off && <HiddenChip own={i.hidden} />}
        <HideBtn kind="item" id={i.id} name={i.title} hidden={i.hidden} />
        <PreviewBtn to={`/lesson/${i.id}`}>معاينة كطالب</PreviewBtn>
        {i.type === "quiz" && (
          <Link className="btn pri" href={`/admin/quizzes/${i.id}`}>
            أسئلة الاختبار
          </Link>
        )}
      </Title>
      <ItemEditor
        key={i.id}
        assets={lib.map(({ createdAt: _a, error: _e, ...a }) => a)}
        codes={codes}
        back={`/admin/content?course=${c!.slug}`}
        item={{
          id: i.id,
          type: i.type,
          title: i.title,
          status: i.status,
          publishOn: i.publishOn,
          isFree: i.isFree,
          tags: i.tags,
          mediaId: i.mediaId,
          body: i.body,
          code: i.code,
          allowDownload: i.allowDownload,
          solutionItemId: i.solutionItemId,
          badge: i.badge,
          note: i.note,
        }}
        stamps={x.stamps.map((s) => `${clock(s.sec)} ${s.label}`).join("\n")}
        files={x.files.map((f) => ({ mediaId: f.mediaId, label: f.label }))}
        java={
          i.type === "code"
            ? x.code.map((j) => ({ id: j.id, name: j.name, exercises: j.exercises, code: j.code }))
            : []
        }
        groups={i.codeGroups}
        courseId={i.courseId}
        solves={solves.map(({ x, on }) => ({
          id: x.id,
          title: x.title,
          live: x.live,
          n: examSize(x).n,
          on,
        }))}
        exam={
          x.exam && {
            kind: x.exam.kind,
            minutes: x.exam.minutes,
            termLabel: x.exam.termLabel,
            doctor: x.exam.doctor,
            chapters: x.exam.chapters,
            questionsMediaId: x.exam.questionsMediaId,
            answersMediaId: x.exam.answersMediaId,
            bankExamId: x.exam.bankExamId,
            videos: x.vids.map((v) => ({ mediaId: v.mediaId, title: v.title })),
          }
        }
      />
    </>
  );
}
