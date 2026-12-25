import type { Metadata } from "next";
import { guard } from "@/components/admin/guard";
import { AdminBody } from "@/components/admin/bar";
import { Side } from "@/components/admin/side";
import { adminNav } from "@/lib/admin-nav";
import { previewMode } from "@/lib/auth";
import { history } from "@/lib/undo";
export const metadata: Metadata = {
  title: { default: "لوحة التحكم", template: "%s — لوحة التحكم" },
  robots: { index: false, follow: false },
};
export default async function Layout({ children }: { children: React.ReactNode }) {
  const u = (await guard("home"))!,
    [list, ops, mode] = await Promise.all([adminNav(), history(u.id), previewMode()]);
  return (
    <div className="wrap adm">
      <Side list={list ?? []} />
      <AdminBody ops={ops} pv={!!mode}>
        {children}
      </AdminBody>
    </div>
  );
}
