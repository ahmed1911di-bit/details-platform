import { eq } from "drizzle-orm";
import { db, mediaAssets } from "@/db";
import { ApiError } from "@/lib/api";
import { verify } from "@/lib/crypto";
import { respond, sameOrigin } from "@/lib/http";
import { receiveLocal } from "@/lib/media";

/** استقبال الملف على القرص المحلي. الرابط موقّع وينعطى فقط لمن عنده صلاحية المكتبة. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { id } = await params;
    if (
      !sameOrigin(req) ||
      verify<{ id: string }>(new URL(req.url).searchParams.get("t") ?? "", "upload")?.id !== id
    )
      throw new ApiError(403, "رابط الرفع انتهى");
    const [a] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, id));
    if (!a || a.provider !== "local" || a.status !== "uploading" || !req.body)
      throw new ApiError(400, "الملف مرفوع من قبل");
    await receiveLocal(a, req.body);
    return { ok: true };
  });
}
