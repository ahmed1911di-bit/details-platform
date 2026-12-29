import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFPage, type RGB } from "pdf-lib";
import { LOGO } from "@/components/logo-svg";
import { ARABIC, ARABIC_B, LATIN, LATIN_B } from "./font-invoice";
import { fdate, sarText } from "./fmt";
import type { InvoiceRow } from "./invoice";

/**
 * الفاتورة كملف PDF من الخادم، عشان زر التحميل يشتغل في كل جهاز (طباعة المتصفح ما تشتغل إذا الموقع مفتوح من
 * أيقونة الشاشة الرئيسية). الحروف مرسومة، فالعربي يطلع متصل وصحيح في كل برنامج
 */
type Path = { translate(x: number, y: number): Path; scale(x: number, y: number): Path; toSVG(): string };
type Shaper = {
  unitsPerEm: number;
  layout(s: string): {
    glyphs: { path: Path }[];
    positions: { xAdvance: number; xOffset: number; yOffset: number }[];
  };
};
const made = new Map<string, Shaper>(),
  load = (b: string) => {
    let f = made.get(b);
    if (!f) {
      f = (fontkit as unknown as { create(b: Uint8Array): Shaper }).create(
        new Uint8Array(Buffer.from(b, "base64")),
      );
      made.set(b, f);
    }
    return f;
  };
const INK = rgb(0.06, 0.08, 0.16),
  MUT = rgb(0.36, 0.39, 0.48),
  LINE = rgb(0.87, 0.88, 0.92),
  GREEN = rgb(0.06, 0.55, 0.36),
  VIOLET = rgb(0.4, 0.31, 0.85),
  WARN = rgb(0.68, 0.38, 0.02);
type Style = { size?: number; bold?: boolean; color?: RGB };

/** يقسم النص لمقاطع عربية وإنجليزية، ويرتبها من اليمين. الكلمات الإنجليزية والأرقام المتجاورة تبقى قطعة وحدة */
function runs(text: string) {
  const clean = text
    .normalize("NFC")
    .replace(/[\u2066-\u2069\u200e\u200f]/g, "")
    .replace(/\u00a0/g, " ");
  return (
    clean.match(/[\u0600-\u06ff]+|[^\u0600-\u06ff\s](?:[^\u0600-\u06ff]*[^\u0600-\u06ff\s])?|\s+/g) ?? []
  );
}
const shape = (t: string, size: number, bold: boolean) => {
  const f = load(/[\u0600-\u06ff]/.test(t) ? (bold ? ARABIC_B : ARABIC) : bold ? LATIN_B : LATIN),
    k = size / f.unitsPerEm,
    { glyphs, positions } = f.layout(t);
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
};
function put(page: PDFPage, text: string, side: "right" | "left", x: number, y: number, s: Style = {}) {
  const { size = 11, bold = false, color = INK } = s,
    parts = runs(text).map((t) => (/^\s+$/.test(t) ? { d: "", w: size * 0.27 } : shape(t, size, bold))),
    w = parts.reduce((n, p) => n + p.w, 0);
  let at = side === "right" ? x : x + w;
  for (const p of parts) {
    at -= p.w;
    if (p.d) page.drawSvgPath(p.d, { x: at, y, color, borderWidth: 0 });
  }
  return w;
}
/** أطول من العرض المتاح؟ نصغره لين يدخل */
const fit = (text: string, max: number, s: Style = {}) => {
  let size = s.size ?? 11;
  const wide = () =>
    runs(text).reduce((n, t) => n + (/^\s+$/.test(t) ? size * 0.27 : shape(t, size, !!s.bold).w), 0);
  while (size > 6 && wide() > max) size -= 0.5;
  return { ...s, size };
};
/** الشعار نفسه المستخدم في الموقع */
function logo(page: PDFPage, right: number, top: number, w: number) {
  const k = w / 3915,
    x0 = right - w + 40 * k,
    y0 = top - 40 * k;
  for (const [, tx, ty, s = "1", inner] of LOGO.matchAll(
    /<g transform="translate\(([-\d.]+) ([-\d.]+)\)(?: scale\(([\d.]+)\))?">(.*?)<\/g>/gs,
  )) {
    const px = x0 + +tx * k,
      py = y0 - +ty * k,
      m = +s * k,
      tone = (c: string) => (c === "lp" ? VIOLET : c === "lt" ? INK : GREEN);
    for (const [, d, c] of inner.matchAll(/<path d="([^"]+)" class="(\w+)"/g))
      page.drawSvgPath(d, { x: px, y: py, scale: m, color: tone(c), borderWidth: 0 });
    for (const [, x, y, a, b, c] of inner.matchAll(
      /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*class="(\w+)"/g,
    ))
      page.drawRectangle({
        x: px + +x * m,
        y: py - (+y + +b) * m,
        width: +a * m,
        height: +b * m,
        color: tone(c),
      });
  }
  for (const [, tx, ty, d] of LOGO.matchAll(
    /<path transform="translate\(([-\d.]+) ([-\d.]+)\)" d="([^"]+)"/g,
  ))
    page.drawSvgPath(d, { x: x0 + +tx * k, y: y0 - +ty * k, scale: k, color: GREEN, borderWidth: 0 });
}

export async function invoicePdf({ o, c, u, k, t, r }: InvoiceRow, gone = false) {
  const doc = await PDFDocument.create(),
    page = doc.addPage([595.28, 841.89]),
    L = 56,
    R = 595.28 - 56,
    back = o.status === "refunded";
  doc.setTitle(`Details invoice ${o.number}`);
  doc.setCreator("Details");
  const rule = (y: number, color = LINE, thickness = 1) =>
    page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness, color });
  logo(page, R, 790, 132);
  put(page, "شروحات مواد Java", "right", R, 722, { size: 11, color: MUT });
  put(page, "فاتورة رقم", "left", L, 775, { size: 11, color: MUT });
  put(page, String(o.number), "left", L, 748, { size: 22, bold: true });
  put(page, back ? "مستردة" : "مدفوعة", "left", L, 724, {
    size: 12,
    bold: true,
    color: back ? WARN : GREEN,
  });
  if (o.provider === "mock" && o.total > 0)
    put(page, "فاتورة تجريبية، بدون فلوس فعلية", "left", L, 704, { size: 10, color: WARN });
  rule(690);
  const who: [string, string][] = [
    ["المشتري", gone ? "حساب محذوف" : (u.name ?? "—")],
    ...((gone ? null : (u.phone ?? u.email))
      ? [[u.phone ? "رقم الجوال" : "الإيميل", (u.phone ?? u.email)!] as [string, string]]
      : []),
    ["تاريخ الدفع", fdate(o.paidAt ?? o.createdAt)],
    ["طريقة الدفع", o.total === 0 && !o.discount ? "بدون دفع" : o.method || "—"],
  ];
  let y = 660;
  for (const [a, b] of who) {
    put(page, a, "right", R, y, { size: 11, color: MUT });
    put(page, b, "right", R - 110, y, fit(b, R - 110 - L, { size: 12, bold: true }));
    y -= 26;
  }
  y -= 14;
  page.drawRectangle({ x: L, y: y - 10, width: R - L, height: 30, color: rgb(0.95, 0.95, 0.99) });
  put(page, "الوصف", "right", R - 12, y, { size: 11, bold: true, color: MUT });
  put(page, "المبلغ", "left", L + 12, y, { size: 11, bold: true, color: MUT });
  const row = (a: string, sub: string, n: string, s: Style = {}) => {
    y -= 38;
    put(page, a, "right", R - 12, y, fit(a, 330, { size: 13, bold: true, ...s }));
    put(page, n, "left", L + 12, y, { size: 13, bold: true, ...s });
    if (sub) {
      y -= 20;
      put(page, sub, "right", R - 12, y, fit(sub, 330, { size: 10.5, color: MUT }));
    }
    rule(y - 16);
  };
  row(
    `اشتراك ${c.name}`,
    [c.code, t, o.groupId && "بسعر المجموعة"].filter(Boolean).join("، "),
    sarText(o.price),
  );
  if (o.discount > 0)
    row(k ? `خصم كوبون ${k}` : "الخصم", "", `−${sarText(o.discount)}`, { bold: false, size: 12 });
  row("الإجمالي", "", sarText(o.total), { size: 16 });
  if (back)
    row(`رجع للطالب${r ? ` بتاريخ ${fdate(r.createdAt)}` : ""}`, "", `−${sarText(r?.amount ?? o.total)}`, {
      size: 12,
      color: WARN,
    });
  return doc.save();
}
