/** قراءة وكتابة ملفات Excel الحقيقية (.xlsx) بدون مكتبات ثقيلة */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { bad } from "./api";

const xml = (s: string) =>
  s
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
    .replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const un = (s: string) =>
  s.replace(
    /&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-fA-F]+);/g,
    (_, e) =>
      ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" })[e as "lt"] ??
      String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : +e.slice(1)),
  );
const colName = (i: number): string =>
  (i >= 26 ? colName(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
const colIndex = (ref: string) =>
  [...ref.replace(/\d/g, "")].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;

export type SheetData = {
  name: string;
  head: string[];
  rows: (string | number)[][];
  widths?: number[];
  /** أرقام الصفوف الغامقة، من صفر */ strong?: number[];
};
/** ملف فيه أكثر من ورقة. العنوان ثابت فوق، ومعه فلتر */
export function writeBook(sheets: SheetData[]) {
  const cell = (v: string | number, r: number, c: number, s: number) =>
    typeof v === "number"
      ? `<c r="${colName(c)}${r}" s="${s}"><v>${v}</v></c>`
      : `<c r="${colName(c)}${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"',
    h = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    od = "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    ap = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  // 0 عادي، 1 عنوان، 2 كسور، 3 صحيح، 4 نص بأسطر، 5 غامق، 6 رقم غامق
  const style = (v: string | number, b: boolean) =>
    typeof v === "number" ? (b ? 6 : Number.isInteger(v) ? 3 : 2) : b ? 5 : v.includes("\n") ? 4 : 0;
  const sheet = (x: SheetData) =>
    `${h}<worksheet ${ns}><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${x.head.map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${x.widths?.[i] ?? 18}" customWidth="1"/>`).join("")}</cols><sheetData>${[x.head, ...x.rows].map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i + 1, c, i ? style(v, !!x.strong?.includes(i - 1)) : 1)).join("")}</row>`).join("")}</sheetData>${x.rows.length > 1 && !x.strong ? `<autoFilter ref="A1:${colName(x.head.length - 1)}${x.rows.length + 1}"/>` : ""}</worksheet>`;
  const safe = (n: string) => xml(n.replace(/[\\/?*[\]:]/g, " ").slice(0, 31));
  const f: Record<string, string> = {
    "[Content_Types].xml": `${h}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${ap}.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${ap}.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="${ap}.styles+xml"/></Types>`,
    "_rels/.rels": `${h}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${od}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${h}<workbook ${ns} xmlns:r="${od}"><sheets>${sheets.map((x, i) => `<sheet name="${safe(x.name)}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${h}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="r${i + 1}" Type="${od}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rs" Type="${od}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `${h}<styleSheet ${ns}><fonts count="3"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF067A52"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE0F6EC"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="7"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf numFmtId="3" applyNumberFormat="1"/><xf applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf fontId="2" fillId="3" applyFont="1" applyFill="1"/><xf numFmtId="4" fontId="2" fillId="3" applyNumberFormat="1" applyFont="1" applyFill="1"/></cellXfs></styleSheet>`,
  };
  sheets.forEach((x, i) => {
    f[`xl/worksheets/sheet${i + 1}.xml`] = sheet(x);
  });
  return zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, strToU8(v)])));
}
export const writeXlsx = (name: string, head: string[], rows: (string | number)[][], widths?: number[]) =>
  writeBook([{ name, head, rows, widths }]);

/** فك ZIP بحد أعلى للحجم بعد الفك (حماية من القنابل المضغوطة) */
export function safeUnzip(buf: Uint8Array, keep: (name: string) => boolean, maxTotal = 30e6) {
  let total = 0,
    n = 0;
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
  const z = safeUnzip(buf, (n) =>
    /^xl\/(sharedStrings\.xml|workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(n),
  );
  const get = (n: string) => (z[n] ? strFromU8(z[n]) : "");
  const texts = (s: string) =>
    [...s.replace(/<rPh[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)]
      .map((m) => un(m[1]))
      .join("");
  const shared = [...get("xl/sharedStrings.xml").matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map((m) =>
    texts(m[1]),
  );
  const rid = /<sheet\s[^>]*r:id="([^"]+)"/.exec(get("xl/workbook.xml"))?.[1];
  const rel = [...get("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\s([^>]*)>/g)]
    .map((m) => m[1])
    .find((a) => a.includes(`Id="${rid}"`));
  const target =
    /Target="([^"]+)"/.exec(rel ?? "")?.[1]?.replace(/^\/?(xl\/)?/, "xl/") ?? "xl/worksheets/sheet1.xml";
  const sheet = get(target);
  if (!sheet) throw bad("ما لقينا ورقة بيانات في الملف");
  const rows: string[][] = [];
  for (const r of sheet.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const c of r[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const i =
        colIndex(/r="([A-Z]+)\d+"/.exec(c[1])?.[1] ?? "") >= 0
          ? colIndex(/r="([A-Z]+)\d+"/.exec(c[1])![1])
          : row.length;
      if (i > 60) continue;
      const t = /t="(\w+)"/.exec(c[1])?.[1],
        v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1] ?? "";
      row[i] = (t === "s" ? (shared[+v] ?? "") : t === "inlineStr" ? texts(c[2] ?? "") : un(v)).trim();
    }
    rows.push(Array.from(row, (x) => x ?? ""));
    if (rows.length > 2001) throw bad("الحد الأعلى 2000 صف في الملف الواحد");
  }
  return rows.filter((r) => r.some(Boolean));
}

/** CSV: مع BOM عشان Excel يقرأ العربي، وحماية من الحقول اللي تبدأ بمعادلة */
export const writeCsv = (rows: (string | number)[][]) =>
  "\uFEFF" +
  rows
    .map((r) =>
      r
        .map((v) => {
          const s = String(v ?? "");
          return `"${(/^[=+\-@\t\r]/.test(s) && typeof v !== "number" ? "'" + s : s).replace(/"/g, '""')}"`;
        })
        .join(","),
    )
    .join("\r\n");
