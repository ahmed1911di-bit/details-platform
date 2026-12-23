import { degrees, PDFDocument, rgb, StandardFonts } from "pdf-lib";

/** يكتب رقم الطالب على كل صفحة بخط خفيف، فأي نسخة تتسرب يتبيّن مصدرها. إذا تعذّر (ملف مقفل مثلًا) يرجع الأصل */
export async function stampPdf(buf: Buffer, text: string): Promise<Uint8Array> {
  try {
    const doc = await PDFDocument.load(buf, { updateMetadata: false }), font = await doc.embedFont(StandardFonts.Helvetica);
    const color = rgb(0.35, 0.35, 0.4);
    for (const p of doc.getPages()) {
      const { x, y, width: w, height: h } = p.getCropBox(), size = Math.min(w, h) / 13, len = font.widthOfTextAtSize(text, size) * Math.SQRT1_2;
      for (const k of [0.27, 0.72]) p.drawText(text, { x: x + (w - len) / 2, y: y + h * k - len / 2, size, font, color, opacity: 0.1, rotate: degrees(45) });
      const s = Math.max(7, size / 5);
      p.drawText(text, { x: x + (w - font.widthOfTextAtSize(text, s)) / 2, y: y + 8, size: s, font, color, opacity: 0.55 });
    }
    return await doc.save();
  } catch (e) {
    console.warn("stamp", (e as Error).message);
    return new Uint8Array(buf);
  }
}
