import { safeEqual } from "@/lib/crypto";
import { need } from "@/lib/env";
import { runJobs } from "@/lib/jobs";
export const maxDuration = 300;
export async function GET(req: Request) {
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${need("CRON_SECRET")}`))
    return new Response(null, { status: 401 });
  return Response.json(await runJobs());
}
