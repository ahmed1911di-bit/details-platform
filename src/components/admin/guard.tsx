import { notFound, redirect } from "next/navigation";
import { Ic } from "@/components/ui";
import { isStaff, realUser, type User } from "@/lib/auth";
import { can, type Perm } from "@/lib/perms";

/** يحمي كل صفحة إدارة في الخادم قبل قراءة أي بيانات. يرجع null إذا المساعد ما عنده الصلاحية. */
export async function guard(perm: Perm): Promise<User | null> {
  const u = await realUser();
  if (!u) redirect("/login?next=/admin");
  if (!isStaff(u)) notFound();
  return can(u, perm) ? u : null;
}
export const Denied = () => (
  <div className="card lockpage">
    <span className="tic">
      <Ic n="lock" />
    </span>
    <h1 style={{ fontSize: 26 }}>ما عندك صلاحية لهذه الصفحة</h1>
    <p className="mut">إذا تحتاجها كلّم مدير المنصة.</p>
  </div>
);
export const Title = ({ t, sub, children }: { t: string; sub?: string; children?: React.ReactNode }) => (
  <div>
    <div className="row tt">
      <h1>{t}</h1>
      <span className="sp" />
      {children}
    </div>
    {sub && (
      <p className="mut" style={{ margin: "4px 0 0" }}>
        {sub}
      </p>
    )}
  </div>
);
export const Kpi = ({ l, v, s }: { l: string; v: React.ReactNode; s?: string }) => (
  <div className="card kpi">
    <span className="sm mut">{l}</span>
    <b>{v}</b>
    {s && <span className="xs mut">{s}</span>}
  </div>
);
