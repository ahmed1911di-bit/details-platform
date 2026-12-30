import { registry } from "@/actions";
import { ApiError, bad } from "@/lib/api";
import { previewMode, realUser } from "@/lib/auth";
import { freshTrees } from "@/lib/content";
import { readText, respond, sameOrigin } from "@/lib/http";
import { canUndo, undoable } from "@/lib/undo";

/** في معاينة الطالب: يجرب الدروس والكويزات، وما يشتري ولا يرسل ولا يعدل حساب */
const IN_PREVIEW = new Set(
  "video file htmlLoad htmlSave opened beat done favorite noteAdd noteEdit noteDelete quizStart quizSave quizSubmit drillCheck drillShow drillReset mistakeCheck mistakeStart bankStart bankExamStart bankRetry bankSave bankCheck bankAgain bankKeep bankMark bankNoTimer bankFinish planTick notifsRead logout preview".split(
    " ",
  ),
);
// أكبر طلب عادي: صورة سؤال (picUp) 6 ملايين حرف
const MAX_BODY = 8e6,
  MAX_STAFF = 60e6;
export async function POST(req: Request, { params }: { params: Promise<{ name: string }> }) {
  const head: Record<string, string> = {};
  return respond(async () => {
    if (!sameOrigin(req)) throw new ApiError(403, "طلب من خارج الموقع");
    if (!req.headers.get("content-type")?.startsWith("application/json"))
      throw new ApiError(415, "صيغة غير مدعومة");
    const { name } = await params;
    if (!Object.hasOwn(registry, name)) throw new ApiError(404, "العملية غير موجودة");
    if (!IN_PREVIEW.has(name) && !req.headers.get("referer")?.includes("/admin") && (await previewMode()))
      throw bad("أنت في معاينة الطالب، وهذا الزر يشتغل للطالب نفسه بس.");
    const op = registry[name as keyof typeof registry];
    // رفع ملفات Java والصور وExcel يجي داخل الطلب نفسه، وهذا للإدارة بس
    if (op.staff && !(await realUser())) throw new ApiError(401, "سجّل دخولك أولًا");
    const text = await readText(req, op.staff ? MAX_STAFF : MAX_BODY);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new ApiError(400, "بيانات غير صحيحة");
    }
    const run = () => op(body) as Promise<unknown>;
    const user = canUndo(name) ? await realUser() : null;
    try {
      if (!user) return await run();
      const { r, op: did } = await undoable(user.id, run);
      // شريط «تراجع» يطلع بعد هذي العملية بس، وإذا فعلًا فيه شي ينرجع
      if (did) head["x-undo"] = encodeURIComponent(JSON.stringify(did));
      return r;
    } finally {
      if (op.staff) freshTrees();
    }
  }, head);
}
