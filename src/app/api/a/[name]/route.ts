import { registry } from "@/actions";
import { ApiError } from "@/lib/api";
import { respond, sameOrigin } from "@/lib/http";

export async function POST(req: Request, { params }: { params: Promise<{ name: string }> }) {
  return respond(async () => {
    if (!sameOrigin(req)) throw new ApiError(403, "طلب من خارج الموقع");
    if (!req.headers.get("content-type")?.startsWith("application/json")) throw new ApiError(415, "صيغة غير مدعومة");
    const { name } = await params;
    if (!Object.hasOwn(registry, name)) throw new ApiError(404, "العملية غير موجودة");
    const body = await req.json().catch(() => { throw new ApiError(400, "بيانات غير صحيحة"); });
    return registry[name as keyof typeof registry](body);
  });
}
