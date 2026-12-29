/**
 * بوابة ستريم (docs.streampay.sa). كل نداءاتها من الخادم بس، والمفتاح ما يطلع للمتصفح.
 * الطالب يدفع في صفحتهم: نسوي منتج بسعر الطلب، ثم رابط دفع لمرة وحدة ينتهي بعد ساعة.
 */
import { createHash, createHmac } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db, settings } from "@/db";
import { safeEqual } from "./crypto";
import { env, need } from "./env";

const token = () => Buffer.from(`${need("STREAM_API_KEY")}:${need("STREAM_API_SECRET")}`).toString("base64");
export class StreamError extends Error {
  constructor(
    msg: string,
    public status: number,
    public code: string,
  ) {
    super(msg);
  }
}
async function api<T>(method: string, path: string, body?: object): Promise<T> {
  const r = await fetch(
    `${env.get("STREAM_API_URL", "https://stream-app-service.streampay.sa").replace(/\/$/, "")}/api/v2${path}`,
    {
      method,
      headers: { "x-api-key": token(), "content-type": "application/json", accept: "application/json" },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    },
  );
  const j = await r.json().catch(() => ({}));
  if (!r.ok)
    throw new StreamError(
      `Stream ${method} ${path.split("?")[0]}: ${r.status} ${j.error?.code ?? ""} ${j.error?.message ?? JSON.stringify(j.detail ?? "").slice(0, 300)}`,
      r.status,
      j.error?.code ?? "",
    );
  return j as T;
}
/** مبالغهم نص بالريال «199.00»، ومبالغنا بالهللات */
export const halalas = (x: string | number | null | undefined) => Math.round(Number(x ?? NaN) * 100);
const riyals = (h: number) => (h / 100).toFixed(2);

type Pay = {
  id: string;
  amount: string;
  currency: string;
  current_status: string;
  payment_method: string | null;
};
type Inv = {
  id: string;
  payment_link_id: string | null;
  total_amount: string;
  paid_amount: string;
  currency: string;
  payments: Pay[] | null;
};

/* ---------- المنتج: واحد لكل مادة وسعر، ونعيد استخدامه عشان ما تتعبى قائمة المنتجات ---------- */
// المنتجات تختلف بين الحساب التجريبي والفعلي، فالحفظ مربوط بالمفتاح
const shelf = () =>
  `stream:${createHash("sha256").update(need("STREAM_API_KEY")).digest("hex").slice(0, 12)}`;
async function product(name: string, amount: number, fresh = false): Promise<{ id: string; old: boolean }> {
  const key = `${name}|${amount}`;
  const [s] = await db.select().from(settings).where(eq(settings.key, shelf()));
  const have = (s?.value as Record<string, string> | undefined)?.[key];
  if (have && !fresh) return { id: have, old: true };
  const { id } = await api<{ id: string }>("POST", "/products", {
    name: name.slice(0, 160),
    type: "ONE_OFF",
    is_one_time: false,
    prices: [{ currency: "SAR", amount: riyals(amount) }],
  });
  await db
    .insert(settings)
    .values({ key: shelf(), value: { [key]: id } })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: sql`${settings.value} || ${JSON.stringify({ [key]: id })}::jsonb` },
    });
  return { id, old: false };
}

/* ---------- العميل: نرسل اسمه وجواله عشان ما يكتبها مرة ثانية ---------- */
type Who = { id: string; name: string | null; phone: string | null; email: string | null };
type Consumer = {
  id: string;
  phone_number: string | null;
  email: string | null;
  is_deleted?: boolean | null;
};
const tail = (p: string | null) => (p ?? "").replace(/\D/g, "").slice(-9);
async function consumer(u: Who): Promise<string | null> {
  const look = async () => {
    for (const q of [u.phone && tail(u.phone), u.email].filter(Boolean) as string[]) {
      const { data } = await api<{ data: Consumer[] }>(
        "GET",
        `/consumers?limit=20&search_term=${encodeURIComponent(q)}`,
      );
      // البحث عندهم جزئي، فما ناخذ إلا المطابق بالكامل
      const c = data.find(
        (c) =>
          !c.is_deleted &&
          (u.phone
            ? tail(c.phone_number) === tail(u.phone)
            : c.email?.toLowerCase() === u.email?.toLowerCase()),
      );
      if (c) return c.id;
    }
    return null;
  };
  try {
    return (
      (await look()) ??
      (
        await api<Consumer>("POST", "/consumers", {
          name: u.name || "طالب",
          ...(u.phone && { phone_number: `+966${tail(u.phone)}` }),
          ...(u.email && { email: u.email }),
          external_id: u.id,
          preferred_language: "AR",
        })
      ).id
    );
  } catch (e) {
    // ما نوقف الدفع عشانها: صفحة ستريم تطلب بياناته بنفسها
    console.error(e);
    return null;
  }
}

/** يرجع رقم رابط الدفع وعنوانه */
export async function streamLink(o: {
  id: string;
  number: number;
  total: number;
  course: string;
  user: Who;
  ok: string;
  back: string;
}) {
  const who = await consumer(o.user);
  const make = (product_id: string) =>
    api<{ id: string; url: string }>("POST", "/payment_links", {
      name: `${o.course} — طلب ${o.number}`,
      currency: "SAR",
      items: [{ product_id, quantity: 1, allow_custom_quantity: false }],
      max_number_of_payments: 1,
      valid_until: new Date(Date.now() + 3600e3).toISOString(),
      success_redirect_url: o.ok,
      failure_redirect_url: o.back,
      // المادة تنفتح بدفعة كاملة وحدة: بدون تقسيط ولا تحويل بنكي
      payment_methods: {
        visa: true,
        mastercard: true,
        amex: false,
        bank_transfer: false,
        installment: false,
      },
      ...(who ? { organization_consumer_id: who } : { contact_information_type: "PHONE" }),
      custom_metadata: { order_id: o.id },
    });
  const p = await product(o.course, o.total);
  const l = await make(p.id).catch(async (e) => {
    // المنتج المحفوظ انحذف من لوحة ستريم: نسوي غيره
    if (p.old && e instanceof StreamError && [400, 404, 422].includes(e.status))
      return make((await product(o.course, o.total, true)).id);
    throw e;
  });
  const url = new URL(l.url);
  url.searchParams.set("language", "ar");
  return { id: l.id, url: url.toString() };
}
/** يقفل رابط ما اندفع، عشان ما يدفع الطالب مرتين */
export const closeLink = (id: string) => api("PATCH", `/payment_links/${id}/status`, { status: "INACTIVE" });

const DONE = ["SUCCEEDED", "SETTLED"];
const METHOD: Record<string, string> = {
  MADA: "مدى",
  VISA: "فيزا",
  MASTERCARD: "ماستركارد",
  AMEX: "أمريكان إكسبريس",
  APPLE_PAY: "Apple Pay",
  SAMSUNG_PAY: "Samsung Pay",
};
/** نسأل ستريم عن رابط الطلب: اندفع كامل بالريال؟ */
export async function streamPaid(
  link: string,
  total: number,
): Promise<{ state: "paid"; ref: string; method: string } | { state: "failed" | "pending" | "mismatch" }> {
  const { data } = await api<{ data: Inv[] }>(
    "GET",
    `/invoices?payment_link_id=${encodeURIComponent(link)}&include_payments=true&limit=20`,
  );
  const mine = data.filter((i) => i.payment_link_id === link),
    pays = mine.flatMap((i) => (i.payments ?? []).map((p) => ({ i, p })));
  const good = pays.filter(({ p }) => DONE.includes(p.current_status));
  const x = good.find(
    ({ i, p }) =>
      p.currency === "SAR" &&
      i.currency === "SAR" &&
      halalas(p.amount) === total &&
      halalas(i.total_amount) === total,
  );
  if (x) return { state: "paid", ref: x.p.id, method: METHOD[x.p.payment_method ?? ""] ?? "بطاقة" };
  if (good.length) return { state: "mismatch" };
  const dead = ["FAILED", "FAILED_INITIATION", "CANCELED", "EXPIRED"];
  return {
    state: pays.length && pays.every(({ p }) => dead.includes(p.current_status)) ? "failed" : "pending",
  };
}
export const streamRefunded = async (ref: string) =>
  (await api<Pay>("GET", `/payments/${ref}`)).current_status === "REFUNDED";
export async function streamRefund(ref: string, note: string) {
  try {
    await api("POST", `/payments/${ref}/refund`, {
      refund_reason: "REQUESTED_BY_CUSTOMER",
      refund_note: note.slice(0, 512),
    });
  } catch (e) {
    // انقطع الرد بعد ما نفذوه، أو سواه أحمد من لوحة ستريم: المال راجع، فنكمل
    if (e instanceof StreamError && e.code === "PAYMENT_REFUND_PENDING") return;
    if (!(await streamRefunded(ref).catch(() => false))) throw e;
  }
}
/** X-Webhook-Signature: t=…,v1=hmac(t.body). ما نرفض القديم، لأنهم يعيدون الإرسال لين 12 ساعة، والإشعار ينبّه بس */
export function streamSigned(raw: string, header: string | null) {
  const part = (k: string) =>
    header
      ?.split(",")
      .map((x) => x.trim())
      .find((x) => x.startsWith(`${k}=`))
      ?.slice(k.length + 1);
  const t = part("t"),
    v1 = part("v1");
  if (!t || !v1) return false;
  return safeEqual(
    v1,
    createHmac("sha256", need("STREAM_WEBHOOK_SECRET")).update(`${t}.${raw}`).digest("hex"),
  );
}
