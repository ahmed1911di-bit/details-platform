import { redirect } from "next/navigation";
/** الاختبار صار داخل صفحة الدرس. الروابط القديمة تتحول لمكانه */
export default async function Quiz({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ r?: string }>;
}) {
  const [{ id }, { r }] = await Promise.all([params, searchParams]),
    ok = /^[0-9a-f-]{36}$/;
  redirect(ok.test(id) ? `/lesson/${id}${r && ok.test(r) ? `?r=${r}` : ""}` : "/");
}
