import { call } from "@/components/client";
import type { Outcome } from "./types";

export type WaitlistInput = { courseId: string; contact: string };
/** «نبّهني إذا نزلت»: ينحفظ مرة لكل مادة وشخص، والمهمة الدورية ترسل له أول ما ينزل أول درس (tellWaiting في jobs.ts) */
export async function joinWaitlist(input: WaitlistInput): Promise<Outcome> {
  try {
    await call("waitlistJoin", input);
    return { state: "done" };
  } catch (e) {
    return { state: "failed", message: (e as Error).message };
  }
}
