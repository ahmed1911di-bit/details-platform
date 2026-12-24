import { NOT_CONNECTED, type Outcome } from "./types";

export type ContactInput = { topic: string; name: string; reply: string; message: string };
/**
 * نموذج «تواصل» لما ما يكون فيه واتساب ولا بريد في إعدادات الموقع.
 * إذا فيه واحد منهم، الصفحة تفتحه برسالة جاهزة وما تحتاج خادم.
 *
 * TODO(backend): احفظ الرسالة وأرسلها لبريد المدرّس، مع حد لعدد الرسائل من نفس الجهاز.
 */
export async function sendContact(input: ContactInput): Promise<Outcome> {
  void input;
  return NOT_CONNECTED;
}
