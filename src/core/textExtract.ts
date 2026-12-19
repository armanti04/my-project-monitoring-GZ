// Чтение PDF, DOC, DOCX, XLS, XLSX, RTF, ZIP, RAR, TXT и сканов (OCR, русский и казахский) (D-2).
// Повреждённый файл не останавливает обработку: возвращается ошибка в результате.
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

export interface ExtractedFile {
  name: string;
  pages: string[];
  /** 0..1, для OCR - средняя уверенность распознавания; 1 для текстовых файлов. */
  quality: number;
  error?: string;
  ocr?: boolean;
}

const MAX_ARCHIVE_ENTRIES = 300;
const MAX_ARCHIVE_BYTES = 300 * 1024 * 1024;
const MAX_OCR_PAGES = 30;

const ocrEnabled = () => process.env.OCR_ENABLED !== "0";

function decodeText(buf: Buffer): string {
  const utf8 = new TextDecoder("utf-8", { fatal: false }).decode(buf);
  if (!utf8.includes("�")) return utf8.replace(/^﻿/, "");
  try {
    return new TextDecoder("windows-1251").decode(buf);
  } catch {
    return utf8;
  }
}

let ocrWorkerPromise: Promise<import("tesseract.js").Worker> | null = null;
async function ocrImage(img: Buffer | Uint8Array): Promise<{ text: string; confidence: number }> {
  if (!ocrWorkerPromise) {
    // TESSDATA_DIR - локальные языковые файлы (в Docker - из пакетов tesseract-ocr-rus/kaz), без скачивания из сети.
    const local = process.env.TESSDATA_DIR;
    ocrWorkerPromise = import("tesseract.js").then((t) =>
      t.createWorker(["rus", "kaz"], 1, local ? { langPath: local, gzip: false, cachePath: path.resolve("data", "tessdata") } : { cachePath: path.resolve("data", "tessdata") }),
    );
  }
  const worker = await ocrWorkerPromise;
  const { data } = await worker.recognize(Buffer.from(img));
  return { text: data.text ?? "", confidence: (data.confidence ?? 0) / 100 };
}

async function extractPdf(buf: Buffer, name: string): Promise<ExtractedFile> {
  const { getDocumentProxy, extractText, renderPageAsImage } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text, totalPages } = await extractText(pdf, { mergePages: false });
  const chars = text.join("").replace(/\s/g, "").length;
  // Мало текста на страницу - вероятно, скан.
  if (chars / Math.max(1, totalPages) >= 80) return { name, pages: text, quality: 1 };
  if (!ocrEnabled()) {
    return { name, pages: text, quality: 0.1, error: "Похоже на скан: распознавание (OCR) выключено" };
  }
  const pages: string[] = [];
  let conf = 0;
  const n = Math.min(totalPages, MAX_OCR_PAGES);
  for (let p = 1; p <= n; p++) {
    const img = await renderPageAsImage(pdf, p, { canvasImport: () => import("@napi-rs/canvas"), scale: 2 });
    const r = await ocrImage(img);
    pages.push(r.text);
    conf += r.confidence;
  }
  return {
    name,
    pages,
    quality: Math.round((conf / Math.max(1, n)) * 100) / 100,
    ocr: true,
    error: totalPages > n ? `Распознаны первые ${n} из ${totalPages} страниц` : undefined,
  };
}

async function extractDocx(buf: Buffer, name: string): Promise<ExtractedFile> {
  const mammoth = await import("mammoth");
  const r = await mammoth.extractRawText({ buffer: buf });
  return { name, pages: [r.value], quality: 1 };
}

async function extractSheet(buf: Buffer, name: string): Promise<ExtractedFile> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(buf, { type: "buffer", cellFormula: false, cellHTML: false });
  const pages = wb.SheetNames.map((s) => `${s}\n${XLSX.utils.sheet_to_csv(wb.Sheets[s], { FS: " | " })}`);
  return { name, pages, quality: 1 };
}

function stripRtf(rtf: string): string {
  return rtf
    .replace(/\\'([0-9a-f]{2})/gi, (_m, h) => new TextDecoder("windows-1251").decode(Uint8Array.of(parseInt(h, 16))))
    .replace(/\\u(-?\d+)\??/g, (_m, c) => String.fromCharCode(c < 0 ? 65536 + +c : +c))
    .replace(/\\par[d]?/g, "\n")
    .replace(/\{\\\*[^{}]*\}/g, "")
    .replace(/\\[a-z]+-?\d* ?/gi, "")
    .replace(/[{}]/g, "")
    .replace(/\n{3,}/g, "\n\n");
}

/** DOC/RTF через LibreOffice, если он установлен (SOFFICE_PATH или soffice в PATH). */
async function convertWithSoffice(buf: Buffer, ext: string): Promise<string | null> {
  const soffice = process.env.SOFFICE_PATH || "soffice";
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "zm-"));
  const src = path.join(dir, `in${ext}`);
  try {
    await fs.writeFile(src, buf);
    await new Promise<void>((resolve, reject) =>
      execFile(soffice, ["--headless", "--convert-to", "txt:Text (encoded):UTF8", "--outdir", dir, src], { timeout: 120_000 }, (err) =>
        err ? reject(err) : resolve(),
      ),
    );
    return await fs.readFile(path.join(dir, "in.txt"), "utf8");
  } catch {
    return null;
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function extractArchive(buf: Buffer, name: string, kind: "zip" | "rar", depth: number): Promise<ExtractedFile[]> {
  const entries: { name: string; data: Buffer }[] = [];
  let total = 0;
  if (kind === "zip") {
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(buf);
    for (const f of Object.values(zip.files)) {
      if (f.dir) continue;
      if (entries.length >= MAX_ARCHIVE_ENTRIES) break;
      const data = await f.async("nodebuffer");
      total += data.length;
      if (total > MAX_ARCHIVE_BYTES) throw new Error("Архив слишком большой после распаковки");
      entries.push({ name: f.name, data });
    }
  } else {
    const { createExtractorFromData } = await import("node-unrar-js");
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    const extractor = await createExtractorFromData({ data: ab });
    const { files } = extractor.extract();
    for (const f of files) {
      if (f.fileHeader.flags.directory || !f.extraction) continue;
      if (entries.length >= MAX_ARCHIVE_ENTRIES) break;
      total += f.extraction.length;
      if (total > MAX_ARCHIVE_BYTES) throw new Error("Архив слишком большой после распаковки");
      entries.push({ name: f.fileHeader.name, data: Buffer.from(f.extraction) });
    }
  }
  const out: ExtractedFile[] = [];
  for (const e of entries) {
    const inner = await extractAny(e.data, `${name}/${e.name}`, depth + 1);
    out.push(...inner);
  }
  return out;
}

/** Извлекает текст из файла любого поддерживаемого типа. Архивы раскрываются в список файлов. */
export async function extractAny(buf: Buffer, name: string, depth = 0): Promise<ExtractedFile[]> {
  const ext = path.extname(name).toLowerCase();
  try {
    switch (ext) {
      case ".pdf":
        return [await extractPdf(buf, name)];
      case ".docx":
        return [await extractDocx(buf, name)];
      case ".xlsx":
      case ".xls":
        return [await extractSheet(buf, name)];
      case ".rtf": {
        const viaOffice = await convertWithSoffice(buf, ext);
        return [{ name, pages: [viaOffice ?? stripRtf(decodeText(buf))], quality: viaOffice ? 1 : 0.8 }];
      }
      case ".doc": {
        const viaOffice = await convertWithSoffice(buf, ext);
        if (viaOffice) return [{ name, pages: [viaOffice], quality: 1 }];
        return [{ name, pages: [], quality: 0, error: "Для чтения DOC нужен LibreOffice (укажите SOFFICE_PATH)" }];
      }
      case ".zip":
      case ".rar":
        if (depth > 2) return [{ name, pages: [], quality: 0, error: "Слишком глубокая вложенность архивов" }];
        return await extractArchive(buf, name, ext === ".zip" ? "zip" : "rar", depth);
      case ".txt":
      case ".csv":
      case ".md":
        return [{ name, pages: decodeText(buf).split("\f"), quality: 1 }];
      case ".jpg":
      case ".jpeg":
      case ".png":
      case ".tif":
      case ".tiff":
      case ".bmp": {
        if (!ocrEnabled()) return [{ name, pages: [], quality: 0, error: "Распознавание (OCR) выключено" }];
        const r = await ocrImage(buf);
        return [{ name, pages: [r.text], quality: r.confidence, ocr: true }];
      }
      default:
        return [{ name, pages: [], quality: 0, error: `Формат ${ext || "без расширения"} не поддерживается` }];
    }
  } catch (e) {
    return [{ name, pages: [], quality: 0, error: `Не удалось прочитать файл: ${(e as Error).message}` }];
  }
}
