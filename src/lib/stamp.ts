import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { ARABIC_TTF } from "./font-arabic";

type Glyph = { advanceWidth: number; path: { translate(x: number, y: number): Glyph["path"]; scale(x: number, y: number): Glyph["path"]; toSVG(): string } };
type Shaper = { unitsPerEm: number; layout(s: string): { glyphs: Glyph[]; positions: { xAdvance: number; xOffset: number; yOffset: number }[] } };
let font: Shaper | null = null;
const shaper = () => (font ??= (fontkit as unknown as { create(b: Uint8Array): Shaper }).create(new Uint8Array(Buffer.from(ARABIC_TTF, "base64"))));
/** الكلمة العربية كرسمة: الحروف متصلة صح في كل برامج PDF بدون ما نضيف خط للملف */
function arabicWord(w: string, size: number) {
  const f = shaper(), k = size / f.unitsPerEm, { glyphs, positions } = f.layout(w);
  let at = 0;
  const d = glyphs.map((g, i) => { const p = positions[i], s = g.path.translate(at + p.xOffset, p.yOffset).scale(k, -k).toSVG(); at += p.xAdvance; return s; }).join("");
  return { d, w: at * k };
}

/** سطر واحد صغير أسفل كل صفحة: اسم الطالب - جواله. ما يغطي على المحتوى. إذا تعذّر (ملف مقفل مثلًا) يرجع الأصل */
export async function stampPdf(buf: Buffer, name: string, contact: string): Promise<Uint8Array> {
  try {
    const doc = await PDFDocument.load(buf, { updateMetadata: false }), latin = await doc.embedFont(StandardFonts.Helvetica), color = rgb(0.45, 0.45, 0.5), opacity = 0.8;
    const ok = new Set(latin.getCharacterSet()), ascii = (s: string) => [...s].filter((c) => ok.has(c.codePointAt(0)!)).join("").trim();
    // نفصل العربي عن غيره. الاسم العربي على يمين الرقم وكلماته من اليمين
    const runs = name.normalize("NFC").match(/[\u0621-\u063a\u0640-\u0652\u0670\u0679\u067e\u0686\u0698\u06a4\u06a9\u06af\u06cc]+|[^\u0600-\u06ff\ufe00-\ufeff]+/g) ?? [];
    const words = runs.map((t) => (/[\u0600-\u06ff]/.test(t) ? { ar: t } : { en: ascii(t) })).filter((x) => x.ar || x.en) as { ar?: string; en?: string }[];
    const num = { en: ascii(contact) }, dash = { en: "-" }, rtl = words.some((x) => x.ar);
    const line: { ar?: string; en?: string }[] = !words.length ? [num] : rtl ? [num, dash, ...words.reverse()] : [...words, dash, num];
    for (const p of doc.getPages()) {
      const box = p.getCropBox(), size = Math.min(8, Math.max(6, box.width / 85)), gap = size * 0.32;
      const parts = line.map((k) => (k.ar ? arabicWord(k.ar, size * 1.05) : { t: k.en!, w: latin.widthOfTextAtSize(k.en!, size) }));
      let x = box.x + (box.width - parts.reduce((n, k) => n + k.w, gap * (parts.length - 1))) / 2;
      const y = box.y + 9;
      for (const k of parts) {
        if ("d" in k) p.drawSvgPath(k.d, { x, y, color, opacity }); else p.drawText(k.t, { x, y, size, font: latin, color, opacity });
        x += k.w + gap;
      }
    }
    return await doc.save();
  } catch (e) {
    console.warn("stamp", (e as Error).message);
    return new Uint8Array(buf);
  }
}
