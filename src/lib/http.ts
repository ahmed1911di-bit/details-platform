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
export async function respond(run: () => Promise<unknown>) {
  try {
    return Response.json(await run(), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof ApiError) return Response.json({ error: e.message, ...e.data }, { status: e.status });
    console.error(e);
    return Response.json({ error: "صار خطأ عندنا. حاول مرة ثانية." }, { status: 500 });
  }
}
