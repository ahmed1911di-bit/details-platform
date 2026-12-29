import { asc } from "drizzle-orm";
import { db, mediaFolders } from "@/db";
import { Denied, guard, Title } from "@/components/admin/guard";
import { MediaTable } from "@/components/admin/media";
import { coursesWithHidden } from "@/lib/content";
import { library } from "@/lib/library";
import { can } from "@/lib/perms";
import { quizPlaces } from "@/lib/quiz-places";
export const metadata = { title: "مكتبة الوسائط" };
export default async function Page() {
  const u = await guard("media");
  if (!u) return <Denied />;
  const [lib, places, folds] = await Promise.all([
    library(),
    coursesWithHidden().then((l) => quizPlaces(l.map((c) => c.id))),
    db.select().from(mediaFolders).orderBy(asc(mediaFolders.createdAt)),
  ]);
  return (
    <>
      <Title t="مكتبة الوسائط" sub="كل ملف ينرفع مرة واحدة ويُستخدم في أكثر من مكان بدون تكرار." />
      <MediaTable
        places={places}
        lessons={can(u, "content")}
        folds={folds.map(({ id, name, parentId }) => ({ id, name, parentId }))}
        list={lib.map(({ createdAt, spots, ...a }) => ({
          ...a,
          at: createdAt.toISOString(),
          placed: spots.length > 0,
        }))}
      />
    </>
  );
}
