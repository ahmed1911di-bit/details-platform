import { ApiError } from "./api";
import { siteUrl } from "./env";

/** حماية CSRF: كل طلب كتابة لازم يجي من نفس الموقع */
export function sameOrigin(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const o = req.headers.get("origin");
  if (!o) return false;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(o).host === host || o === siteUrl();
  } catch {
    return false;
  }
}
/** يقرأ الطلب بحد أعلى، ويوقف أول ما يتجاوزه بدون ما يحمّله كله في الذاكرة */
export async function readText(req: Request, max: number) {
  const big = () => new ApiError(413, "حجم الطلب أكبر من المسموح");
  if (Number(req.headers.get("content-length") ?? 0) > max) throw big();
  const parts: Uint8Array[] = [];
  let n = 0;
  for await (const p of (req.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    n += p.length;
    if (n > max) throw big();
    parts.push(p);
  }
  return Buffer.concat(parts).toString("utf8");
}
/** إشعارات بوابات الدفع: نص صغير، والأكبر منه مو منها */
export const HOOK_MAX = 1e6;
export const hookText = (req: Request) => readText(req, HOOK_MAX).catch(() => null);
export async function respond(run: () => Promise<unknown>, head: Record<string, string> = {}) {
  try {
    const r = await run();
    return Response.json(r, { headers: { "cache-control": "no-store", ...head } });
  } catch (e) {
    if (e instanceof ApiError) return Response.json({ error: e.message, ...e.data }, { status: e.status });
    console.error(e);
    return Response.json({ error: "صار خطأ عندنا. حاول مرة ثانية." }, { status: 500 });
  }
}
