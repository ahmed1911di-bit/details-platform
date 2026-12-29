import type { z } from "zod";
import { ApiError, forbidden } from "@/lib/api";
import { allowed, currentUser, isStaff, realUser, type User } from "@/lib/auth";
import type { Perm } from "@/lib/perms";

type Need = "any" | "user" | "student" | { perm: Perm };
type UserFor<N> = N extends "any" ? User | null : User;

/** رسالة التحقق. إذا ما كتبنا لها نص تجي بالإنجليزي من المكتبة، فنبدلها برسالة عربية مفهومة */
export function say(i?: {
  code?: string;
  message: string;
  minimum?: unknown;
  maximum?: unknown;
  origin?: unknown;
}) {
  if (!i) return "بيانات غير صحيحة";
  if (/[\u0600-\u06FF]/.test(i.message)) return i.message;
  const num = i.origin === "number" || i.origin === "int";
  if (i.code === "too_small")
    return num
      ? `الرقم لازم يكون ${i.message.includes(">=") ? `${String(i.minimum)} أو أكثر` : `أكبر من ${String(i.minimum)}`}`
      : "فيه خانة ناقصة. كمّلها وحاول مرة ثانية.";
  if (i.code === "too_big")
    return num
      ? `الرقم لازم يكون ${String(i.maximum)} أو أقل`
      : `النص أطول من المسموح (${String(i.maximum)} حرف)`;
  if (i.code === "invalid_type") return "فيه خانة ناقصة أو مكتوبة غلط";
  return "بيانات غير صحيحة";
}
/** كل عملية تعلن من يحق له يستدعيها، والفحص هنا في الخادم قبل ما تشتغل */
export function action<I extends z.ZodType, N extends Need, O>(
  need: N,
  input: I,
  run: (input: z.infer<I>, user: UserFor<N>) => Promise<O>,
) {
  const go = async (raw: unknown): Promise<O> => {
    const user = typeof need === "object" ? await realUser() : await currentUser();
    if (need !== "any") {
      if (!user) throw new ApiError(401, "سجّل دخولك أولًا");
      if (need === "student" && user.role !== "student") throw forbidden("هذا الإجراء للطلاب");
      if (typeof need === "object" && (!isStaff(user) || !allowed(user, need.perm))) throw forbidden();
    }
    const p = input.safeParse(raw);
    if (!p.success) throw new ApiError(400, say(p.error.issues[0]));
    return run(p.data, user as UserFor<N>);
  };
  /** عملية إدارة: بعدها نمسح المحفوظ من محتوى المواد (الراوت يسويها بعد ما تنحفظ العملية) */
  return Object.assign(go, { staff: typeof need === "object" });
}
