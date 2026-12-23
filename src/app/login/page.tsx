import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/login";
import { currentUser, isStaff } from "@/lib/auth";
export const metadata: Metadata = { title: "تسجيل / دخول", robots: { index: false } };
/** نقبل مسارًا داخليًا فقط (حماية من التحويل لموقع خارجي) */
const safe = (n?: string) => (n && /^\/(?![\/\\])[\w\-./?=&%]*$/.test(n) ? n : "");
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; new?: string }> }) {
  const [sp, user] = await Promise.all([searchParams, currentUser()]), next = safe(sp.next);
  if (user) redirect(next || (isStaff(user) ? "/admin" : "/my"));
  return <section className="band"><div className="wrap" style={{ maxWidth: 480 }}><LoginForm next={next} start={sp.new ? "up" : "in"} /></div></section>;
}
