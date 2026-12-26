import { eq } from "drizzle-orm";
import { db, pics } from "@/db";

/** صورة سؤال. رقمها عشوائي طويل وما يتغير محتواها، فتنحفظ في المتصفح */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [p] = /^[0-9a-f-]{36}$/.test(id) ? await db.select().from(pics).where(eq(pics.id, id)) : [];
  if (!p) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(p.bytes), {
    headers: {
      "content-type": p.mime,
      "cache-control": "private, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
    },
  });
}
