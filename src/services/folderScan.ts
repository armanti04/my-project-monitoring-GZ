// Реестр документов компании (F-1..F-6). Папка читается только на чтение: здесь нет ни одной операции записи в неё.
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { prisma, parseJson } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { docStatus, parseCompanyDoc } from "@/core/companyDocs";
import { extractAny } from "@/core/textExtract";
import type { DocType } from "@/core/types";
import { createEvent } from "./events";

const SKIP = /(^~\$|^\.|thumbs\.db$|desktop\.ini$)/i;
export const UPLOAD_DIR = path.resolve("data", "uploads");

async function walk(dir: string, out: string[] = []): Promise<string[]> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (e) {
    throw new Error(`Папка недоступна: ${dir} (${(e as Error).message})`);
  }
  for (const e of entries) {
    if (SKIP.test(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p, out);
    else if (e.isFile()) out.push(p);
  }
  return out;
}

export interface ScanResult {
  added: number;
  changed: number;
  removed: number;
  errors: number;
  total: number;
}

/** Применяет ручные правки поверх распознанных значений (ручные правки не перезаписываются). */
function effective<T extends object>(parsed: T, manualJson: string): T {
  return { ...parsed, ...parseJson<Partial<T>>(manualJson, {}) };
}

async function indexFile(absPath: string, origin: "folder" | "upload", companyBin: string, expDays: number) {
  const stat = await fs.stat(absPath);
  const existing = await prisma.companyDoc.findUnique({ where: { path: absPath } });
  if (existing && !existing.deleted && existing.mtimeMs === stat.mtimeMs) return "same" as const;

  const buf = await fs.readFile(absPath);
  const hash = createHash("sha256").update(buf).digest("hex");
  if (existing && !existing.deleted && existing.hash === hash) {
    await prisma.companyDoc.update({ where: { id: existing.id }, data: { mtimeMs: stat.mtimeMs } });
    return "same" as const;
  }

  const files = await extractAny(buf, path.basename(absPath));
  const text = files.flatMap((f) => f.pages).join("\n");
  const error = files.find((f) => f.error)?.error ?? null;
  const parsed = parseCompanyDoc(text, path.basename(absPath));
  const manual = existing?.manual ?? "{}";
  const eff = effective({ ...parsed, ownerBin: parsed.ownerBin, validUntil: parsed.validUntil }, manual);
  const st = docStatus({ type: eff.type as DocType, ownerBin: eff.ownerBin, validUntil: eff.validUntil ? new Date(eff.validUntil) : null, perpetual: eff.perpetual }, companyBin, new Date(), expDays);
  if (error) st.warnings.push(error);

  const data = {
    origin, hash, mtimeMs: stat.mtimeMs, ...parsed, status: text.trim() ? st.status : "needs_review",
    warnings: JSON.stringify(text.trim() ? st.warnings : [...st.warnings, "Текст не извлечён"]),
    text: text.slice(0, 200_000), error, deleted: false,
  };
  if (existing) {
    await prisma.companyDoc.update({ where: { id: existing.id }, data });
    return existing.deleted ? ("added" as const) : ("changed" as const);
  }
  await prisma.companyDoc.create({ data: { path: absPath, ...data } });
  return "added" as const;
}

/** Пересчёт статусов (истекает/просрочен) без чтения файлов - например, раз в сутки. */
export async function refreshDocStatuses(): Promise<void> {
  const s = await getSettings();
  const docs = await prisma.companyDoc.findMany({ where: { deleted: false } });
  for (const d of docs) {
    const m = parseJson<Record<string, unknown>>(d.manual, {});
    const st = docStatus(
      {
        type: ((m.type as string) ?? d.type) as DocType,
        ownerBin: (m.ownerBin as string) ?? d.ownerBin,
        validUntil: "validUntil" in m ? (m.validUntil ? new Date(m.validUntil as string) : null) : d.validUntil,
        perpetual: "perpetual" in m ? Boolean(m.perpetual) : d.perpetual,
      },
      s.companyBin, new Date(), s.docExpiringDays,
    );
    const status = (m.status as string) ?? (d.text?.trim() ? st.status : "needs_review");
    if (status !== d.status) await prisma.companyDoc.update({ where: { id: d.id }, data: { status } });
  }
}

/** Сканирует папку компании и загруженные вручную файлы. Возвращает счётчики изменений. */
export async function scanFolder(): Promise<ScanResult> {
  const s = await getSettings();
  const res: ScanResult = { added: 0, changed: 0, removed: 0, errors: 0, total: 0 };
  const seen = new Set<string>();

  const sources: { dir: string; origin: "folder" | "upload" }[] = [{ dir: s.docsDir, origin: "folder" }];
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  sources.push({ dir: UPLOAD_DIR, origin: "upload" });

  for (const src of sources) {
    const files = await walk(src.dir);
    for (const f of files) {
      seen.add(f);
      res.total++;
      try {
        const r = await indexFile(f, src.origin, s.companyBin, s.docExpiringDays);
        if (r === "added") res.added++;
        if (r === "changed") res.changed++;
      } catch (e) {
        res.errors++;
        await prisma.companyDoc.upsert({
          where: { path: f },
          create: { path: f, origin: src.origin, status: "needs_review", error: (e as Error).message },
          update: { error: (e as Error).message },
        });
      }
    }
  }

  const known = await prisma.companyDoc.findMany({ where: { deleted: false }, select: { id: true, path: true } });
  for (const k of known) {
    if (!seen.has(k.path)) {
      await prisma.companyDoc.update({ where: { id: k.id }, data: { deleted: true } });
      res.removed++;
    }
  }

  if (res.added || res.changed || res.removed) {
    await createEvent({
      key: `doc_changed:${Date.now()}`,
      objectType: "system",
      type: "doc_changed",
      title: `Папка документов: новых ${res.added}, изменённых ${res.changed}, удалённых ${res.removed}`,
      notify: false,
    });
  }
  await refreshDocStatuses();
  return res;
}
