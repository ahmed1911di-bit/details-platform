import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { LoginForm } from "@/components/login";
import { currentUser, isStaff } from "@/lib/auth";
import { env } from "@/lib/env";
export const metadata: Metadata = { title: "تسجيل / دخول", robots: { index: false } };
/** نقبل مسارًا داخليًا فقط (حماية من التحويل لموقع خارجي) */
const safe = (n?: string) => (n && /^\/(?![\/\\])[\w\-./?=&%]*$/.test(n) ? n : "");
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; new?: string }>;
}) {
  const [sp, user] = await Promise.all([searchParams, currentUser()]),
    next = safe(sp.next);
  if (user) redirect(next || (isStaff(user) ? "/admin" : "/my"));
  // جاي من «اشترك الآن» وما سبق دخل من هذا الجهاز: غالبًا طالب جديد، نفتح له «حساب جديد» على طول
  const fresh = /^\/(checkout|group)\//.test(next) && !(await cookies()).has("details_did");
  return (
    <section className="band">
      <div className="wrap" style={{ maxWidth: 480 }}>
        <LoginForm next={next} start={sp.new || fresh ? "up" : "in"} trial={env.sms() === "console"} />
      </div>
    </section>
  );
}
