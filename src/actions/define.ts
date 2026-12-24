import type { z } from "zod";
import { ApiError, forbidden } from "@/lib/api";
import { allowed, currentUser, isStaff, realUser, type User } from "@/lib/auth";
import type { Perm } from "@/lib/perms";

type Need = "any" | "user" | "student" | { perm: Perm };
type UserFor<N> = N extends "any" ? User | null : User;

/** كل عملية تعلن من يحق له يستدعيها، والفحص هنا في الخادم قبل ما تشتغل */
export function action<I extends z.ZodType, N extends Need, O>(need: N, input: I, run: (input: z.infer<I>, user: UserFor<N>) => Promise<O>) {
  return async (raw: unknown): Promise<O> => {
    const user = typeof need === "object" ? await realUser() : await currentUser();
    if (need !== "any") {
      if (!user) throw new ApiError(401, "سجّل دخولك أولًا");
      if (need === "student" && user.role !== "student") throw forbidden("هذا الإجراء للطلاب");
      if (typeof need === "object" && (!isStaff(user) || !allowed(user, need.perm))) throw forbidden();
    }
    const p = input.safeParse(raw);
    if (!p.success) throw new ApiError(400, p.error.issues[0]?.message ?? "بيانات غير صحيحة");
    return run(p.data, user as UserFor<N>);
  };
}
