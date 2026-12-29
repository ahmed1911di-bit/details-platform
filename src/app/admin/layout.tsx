import type { Metadata } from "next";
import { guard } from "@/components/admin/guard";
import { AdminBody } from "@/components/admin/bar";
import { Side } from "@/components/admin/side";
import { adminNav } from "@/lib/admin-nav";
import { previewMode } from "@/lib/auth";
export const metadata: Metadata = {
  title: { default: "لوحة التحكم", template: "%s — لوحة التحكم" },
  robots: { index: false, follow: false },
};
export default async function Layout({ children }: { children: React.ReactNode }) {
  await guard("home");
  const [list, mode] = await Promise.all([adminNav(), previewMode()]);
  return (
    <div className="wrap adm">
      <Side list={list ?? []} />
      <AdminBody pv={!!mode}>{children}</AdminBody>
    </div>
  );
}
