import { currentUser, realUser } from "@/lib/auth";
import { loadInvoice } from "@/lib/invoice";
import { invoicePdf } from "@/lib/invoice-pdf";
import { can } from "@/lib/perms";

/** ملف الفاتورة: لصاحبها، ولمن عنده صلاحية الفواتير */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const [{ id }, u, real] = await Promise.all([params, currentUser(), realUser()]);
  if (!u) return Response.json({ error: "سجّل دخولك أولًا" }, { status: 401 });
  const x = await loadInvoice(id, can(real, "sales") ? null : u.id);
  if (!x) return Response.json({ error: "ما لقينا الفاتورة" }, { status: 404 });
  return new Response((await invoicePdf(x, !!x.u.deletedAt)) as BodyInit, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="details-invoice-${x.o.number}.pdf"`,
      "cache-control": "private, no-store",
    },
  });
}
