import { Denied, guard, Title } from "@/components/admin/guard";
import { MediaTable } from "@/components/admin/media";
import { library } from "@/lib/library";
export const metadata = { title: "مكتبة الوسائط" };
export default async function Page() {
  if (!(await guard("media"))) return <Denied />;
  return <><Title t="مكتبة الوسائط" sub="كل ملف ينرفع مرة واحدة ويُستخدم في أكثر من مكان بدون تكرار." /><MediaTable list={(await library()).map(({ createdAt, ...a }) => ({ ...a, at: createdAt.toISOString() }))} /></>;
}
