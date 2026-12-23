/** قراءة وكتابة ملفات Excel الحقيقية (.xlsx) بدون مكتبات ثقيلة */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { bad } from "./api";

const xml = (s: string) => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const un = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-fA-F]+);/g, (_, e) => ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" })[e as "lt"] ?? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : +e.slice(1)));
const colName = (i: number): string => (i >= 26 ? colName(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
const colIndex = (ref: string) => [...ref.replace(/\d/g, "")].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;

export function writeXlsx(sheet: string, head: string[], rows: (string | number)[][], widths: number[] = []) {
  const cell = (v: string | number, r: number, c: number, s: number) =>
    typeof v === "number" ? `<c r="${colName(c)}${r}" s="${s}"><v>${v}</v></c>` : `<c r="${colName(c)}${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  const all = [head, ...rows].map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i + 1, c, i ? (typeof v === "number" ? 2 : 0) : 1)).join("")}</row>`).join("");
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', h = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const f: Record<string, string> = {
    "[Content_Types].xml": `${h}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    "_rels/.rels": `${h}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${h}<workbook ${ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(sheet.slice(0, 31))}" sheetId="1" r:id="r1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${h}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `${h}<styleSheet ${ns}><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF067A52"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="4" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": `${h}<worksheet ${ns}><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${head.map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${widths[i] ?? 18}" customWidth="1"/>`).join("")}</cols><sheetData>${all}</sheetData></worksheet>`,
  };
  return zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, strToU8(v)])));
}

/** فك ZIP بحد أعلى للحجم بعد الفك (حماية من القنابل المضغوطة) */
export function safeUnzip(buf: Uint8Array, keep: (name: string) => boolean, maxTotal = 30e6) {
  let total = 0, n = 0;
  try {
    return unzipSync(buf, {
      filter: (f) => {
        if (!keep(f.name)) return false;
        total += f.originalSize;
        if (total > maxTotal || ++n > 500) throw bad("الملف المضغوط كبير جدًا");
        return true;
      },
    });
  } catch (e) {
    throw e instanceof Error && "status" in e ? e : bad("تعذّرت قراءة الملف. تأكد إنه غير تالف.");
  }
}

export function readXlsx(buf: Uint8Array): string[][] {
  const z = safeUnzip(buf, (n) => /^xl\/(sharedStrings\.xml|workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(n));
  const get = (n: string) => (z[n] ? strFromU8(z[n]) : "");
  const texts = (s: string) => [...s.replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => un(m[1])).join("");
  const shared = [...get("xl/sharedStrings.xml").matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  const rid = /<sheet\s[^>]*r:id="([^"]+)"/.exec(get("xl/workbook.xml"))?.[1];
  const rel = [...get("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\s([^>]*)>/g)].map((m) => m[1]).find((a) => a.includes(`Id="${rid}"`));
  const target = /Target="([^"]+)"/.exec(rel ?? "")?.[1]?.replace(/^\/?(xl\/)?/, "xl/") ?? "xl/worksheets/sheet1.xml";
  const sheet = get(target);
  if (!sheet) throw bad("ما لقينا ورقة بيانات في الملف");
  const rows: string[][] = [];
  for (const r of sheet.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const c of r[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const i = colIndex(/r="([A-Z]+)\d+"/.exec(c[1])?.[1] ?? "") >= 0 ? colIndex(/r="([A-Z]+)\d+"/.exec(c[1])![1]) : row.length;
      if (i > 60) continue;
      const t = /t="(\w+)"/.exec(c[1])?.[1], v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1] ?? "";
      row[i] = (t === "s" ? shared[+v] ?? "" : t === "inlineStr" ? texts(c[2] ?? "") : un(v)).trim();
    }
    rows.push(Array.from(row, (x) => x ?? ""));
    if (rows.length > 2001) throw bad("الحد الأعلى 2000 صف في الملف الواحد");
  }
  return rows.filter((r) => r.some(Boolean));
}

/** CSV: مع BOM عشان Excel يقرأ العربي، وحماية من الحقول اللي تبدأ بمعادلة */
export const writeCsv = (rows: (string | number)[][]) =>
  "\uFEFF" + rows.map((r) => r.map((v) => { const s = String(v ?? ""); return `"${(/^[=+\-@\t\r]/.test(s) && typeof v !== "number" ? "'" + s : s).replace(/"/g, '""')}"`; }).join(",")).join("\r\n");
