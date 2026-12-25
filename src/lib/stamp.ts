import fontkit from "@pdf-lib/fontkit";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  concatTransformationMatrix,
  PDFDocument,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  StandardFonts,
} from "pdf-lib";
import { ARABIC_TTF } from "./font-arabic";

type Glyph = {
  advanceWidth: number;
  path: {
    translate(x: number, y: number): Glyph["path"];
    scale(x: number, y: number): Glyph["path"];
    toSVG(): string;
  };
};
type Shaper = {
  unitsPerEm: number;
  layout(s: string): { glyphs: Glyph[]; positions: { xAdvance: number; xOffset: number; yOffset: number }[] };
};
let font: Shaper | null = null;
const shaper = () =>
  (font ??= (fontkit as unknown as { create(b: Uint8Array): Shaper }).create(
    new Uint8Array(Buffer.from(ARABIC_TTF, "base64")),
  ));
/** الكلمة العربية كرسمة: الحروف متصلة صح في كل برامج PDF بدون ما نضيف خط للملف */
function arabicWord(w: string, size: number) {
  const f = shaper(),
    k = size / f.unitsPerEm,
    { glyphs, positions } = f.layout(w);
  let at = 0;
  const d = glyphs
    .map((g, i) => {
      const p = positions[i],
        s = g.path
          .translate(at + p.xOffset, p.yOffset)
          .scale(k, -k)
          .toSVG();
      at += p.xAdvance;
      return s;
    })
    .join("");
  return { d, w: at * k };
}

/** ملفات كثيرة تطلع من Word والسكانر «مقفلة للتعديل» وتنفتح بدون كلمة مرور. qpdf يفك هذا القفل ويصلح الملف المكسور */
async function unlock(buf: Buffer) {
  const base = path.join(tmpdir(), randomUUID()),
    a = `${base}.in.pdf`,
    b = `${base}.out.pdf`;
  try {
    await writeFile(a, buf);
    const code = await new Promise<number | null>((ok, no) => {
      const p = spawn("qpdf", ["--decrypt", "--warning-exit-0", a, b], { stdio: "ignore", timeout: 60_000 });
      p.on("error", no);
      p.on("close", ok);
    });
    if (code !== 0) throw new Error(`qpdf ${code}`);
    return await readFile(b);
  } finally {
    await Promise.all([rm(a, { force: true }), rm(b, { force: true })]);
  }
}
async function openPdf(buf: Buffer) {
  try {
    const d = await PDFDocument.load(buf, { updateMetadata: false });
    d.getPages();
    return d;
  } catch {
    return PDFDocument.load(await unlock(buf), { updateMetadata: false });
  }
}
/** عند الرفع: ما نقبل ملف ما نقدر نكتب عليه اسم الطالب */
export const canStamp = (buf: Buffer) =>
  openPdf(buf).then(
    (d) => d.getPageCount() > 0,
    () => false,
  );

/** سطر واحد صغير أسفل كل صفحة: اسم الطالب - جواله. ما يغطي على المحتوى. يرجع null إذا الملف ما ينفتح */
export async function stampPdf(buf: Buffer, name: string, contact: string): Promise<Uint8Array | null> {
  try {
    const doc = await openPdf(buf),
      latin = await doc.embedFont(StandardFonts.Helvetica),
      color = rgb(0.45, 0.45, 0.5),
      opacity = 0.8;
    const ok = new Set(latin.getCharacterSet()),
      ascii = (s: string) =>
        [...s]
          .filter((c) => ok.has(c.codePointAt(0)!))
          .join("")
          .trim();
    // نفصل العربي عن غيره. الاسم العربي على يمين الرقم وكلماته من اليمين
    const runs =
      name
        .normalize("NFC")
        .match(
          /[\u0621-\u063a\u0640-\u0652\u0670\u0679\u067e\u0686\u0698\u06a4\u06a9\u06af\u06cc]+|[^\u0600-\u06ff\ufe00-\ufeff]+/g,
        ) ?? [];
    const words = runs
      .map((t) => (/[\u0600-\u06ff]/.test(t) ? { ar: t } : { en: ascii(t) }))
      .filter((x) => x.ar || x.en) as { ar?: string; en?: string }[];
    const num = ascii(contact) ? [{ en: ascii(contact) }] : [],
      dash = words.length && num.length ? [{ en: "-" }] : [],
      rtl = words.some((x) => x.ar);
    const line: { ar?: string; en?: string }[] = rtl
      ? [...num, ...dash, ...words.reverse()]
      : [...words, ...dash, ...num];
    for (const p of doc.getPages()) {
      const { x: bx, y: by, width: w, height: h } = p.getCropBox(),
        turn = ((p.getRotation().angle % 360) + 360) % 360,
        wide = turn % 180 ? h : w;
      const size = Math.min(8, Math.max(6, wide / 85)),
        gap = size * 0.32;
      const parts = line.map((k) =>
        k.ar ? arabicWord(k.ar, size * 1.05) : { t: k.en!, w: latin.widthOfTextAtSize(k.en!, size) },
      );
      let x = (wide - parts.reduce((n, k) => n + k.w, gap * (parts.length - 1))) / 2;
      const y = 9;
      // الصفحة الملفوفة (سكانر): نكتب بالنسبة لأسفلها مثل ما يشوفها الطالب
      const m =
        turn === 90
          ? [0, 1, -1, 0, bx + w, by]
          : turn === 180
            ? [-1, 0, 0, -1, bx + w, by + h]
            : turn === 270
              ? [0, -1, 1, 0, bx, by + h]
              : [1, 0, 0, 1, bx, by];
      p.pushOperators(
        pushGraphicsState(),
        concatTransformationMatrix(...(m as [number, number, number, number, number, number])),
      );
      for (const k of parts) {
        if ("d" in k) p.drawSvgPath(k.d, { x, y, color, opacity });
        else p.drawText(k.t, { x, y, size, font: latin, color, opacity });
        x += k.w + gap;
      }
      p.pushOperators(popGraphicsState());
    }
    return await doc.save();
  } catch (e) {
    console.error("stamp", (e as Error).message);
    return null;
  }
}
