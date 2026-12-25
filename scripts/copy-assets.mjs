// ينسخ ملفات قارئ PDF إلى مجلد public (يشتغل تلقائيًا بعد npm install)
import { copyFileSync, cpSync, existsSync, mkdirSync } from "node:fs";
const src = "node_modules/pdfjs-dist";
mkdirSync("public/pdf", { recursive: true });
if (existsSync(src)) {
  copyFileSync(`${src}/build/pdf.worker.min.mjs`, "public/pdf.worker.min.mjs");
  for (const d of ["standard_fonts", "cmaps", "wasm"])
    if (existsSync(`${src}/${d}`)) cpSync(`${src}/${d}`, `public/pdf/${d}`, { recursive: true });
}
