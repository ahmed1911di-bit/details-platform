import { BulkImport } from "@/components/admin/bulk";
import { Denied, guard, Title } from "@/components/admin/guard";
export const metadata = { title: "رفع جماعي" };
export default async function Page() {
  if (!(await guard("bulk"))) return <Denied />;
  return (
    <>
      <Title
        t="رفع جماعي"
        sub="ارفع الفيديوهات والملفات في مكتبة الوسائط أولًا، ثم ارفع ملف Excel يرتبها في أماكنها."
      >
        <a className="btn" href="/api/export/bulk-template" download>
          تنزيل نموذج Excel
        </a>
      </Title>
      <BulkImport />
    </>
  );
}
