import { NOT_CONNECTED, type Outcome } from "./types";

export type WaitlistInput = { courseId: string; contact: string };
/**
 * «نبّهني إذا نزلت» لمادة ما نزل محتواها.
 *
 * TODO(backend): احفظ (courseId, contact, userId?) بدون تكرار، وأرسل للمسجّلين أول ما ينزل أول درس داخل Chapter.
 * الربط المقترح: عملية باسم `waitlistJoin` في src/actions/student.ts، وهنا:
 *   try { await call("waitlistJoin", input); return { state: "done" }; }
 *   catch (e) { return { state: "failed", message: (e as Error).message }; }
 */
export async function joinWaitlist(input: WaitlistInput): Promise<Outcome> {
  void input;
  return NOT_CONNECTED;
}
