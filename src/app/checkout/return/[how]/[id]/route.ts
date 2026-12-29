import { siteUrl } from "@/lib/env";

/** الرجوع من صفحة دفع ستريم. ما نصدّق أي خانة في الرابط: صفحة النتيجة تسأل البوابة بنفسها */
export async function GET(_: Request, { params }: { params: Promise<{ how: string; id: string }> }) {
  const { how, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id) || !["ok", "no"].includes(how)) return new Response(null, { status: 404 });
  return Response.redirect(`${siteUrl()}/checkout/result?order=${id}${how === "no" ? "&fail=1" : ""}`, 303);
}
