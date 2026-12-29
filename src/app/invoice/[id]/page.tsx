import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Invoice } from "@/components/invoice";
import { InvoiceFile } from "@/components/invoice-file";
import { NeedLogin } from "@/components/ui";
import { currentUser } from "@/lib/auth";
import { loadInvoice } from "@/lib/invoice";
export const metadata: Metadata = { title: "الفاتورة", robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, user] = await Promise.all([params, currentUser()]);
  if (!user) return <NeedLogin next={`/invoice/${id}`} />;
  const x = await loadInvoice(id, user.role === "admin" ? null : user.id);
  if (!x) notFound();
  return (
    <section className="band">
      <div className="wrap stackg" style={{ maxWidth: 640 }}>
        <h1 className="noprint" style={{ margin: 0 }}>
          الفاتورة
        </h1>
        <Invoice
          o={x.o}
          c={x.c}
          name={x.u.name}
          contact={x.u.phone ?? x.u.email}
          term={x.t}
          coupon={x.k}
          refund={x.r && { amount: x.r.amount, at: x.r.createdAt }}
        />
        <InvoiceFile id={x.o.id} number={x.o.number} />
      </div>
    </section>
  );
}
