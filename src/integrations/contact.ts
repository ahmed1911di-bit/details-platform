import { call } from "@/components/client";
import type { Outcome } from "./types";

export type ContactInput = { topic: string; name: string; reply: string; message: string };
/** رسالة صفحة «تواصل»: تنحفظ في لوحة التحكم (الرسائل والطلبات)، وتروح لبريد الموقع إذا مربوط */
export async function sendContact(input: ContactInput): Promise<Outcome> {
  try {
    await call("contactSend", input);
    return { state: "done" };
  } catch (e) {
    return { state: "failed", message: (e as Error).message };
  }
}
