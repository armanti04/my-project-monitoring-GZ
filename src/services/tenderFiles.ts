// Хранение файлов закупки с версиями и отличиями (D-1, D-5, D-6).
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/db";
import { extractAny } from "@/core/textExtract";

const STORE = path.resolve("data", "tender-files");

/** Простое построчное сравнение: добавленные и удалённые строки (не более 60). */
export function lineDiff(oldText: string, newText: string): string {
  const norm = (t: string) => t.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const a = norm(oldText);
  const b = norm(newText);
  const setA = new Set(a);
  const setB = new Set(b);
  const removed = a.filter((l) => !setB.has(l)).map((l) => `- ${l}`);
  const added = b.filter((l) => !setA.has(l)).map((l) => `+ ${l}`);
  const all = [...removed, ...added];
  if (all.length === 0) return "Текст не изменился (изменилось только оформление файла)";
  return all.slice(0, 60).join("\n") + (all.length > 60 ? `\n… и ещё ${all.length - 60} строк` : "");
}

export async function ingestTenderFile(opts: {
  purchaseId: number;
  lotId?: number | null;
  name: string;
  buf: Buffer;
  url?: string | null;
  manual?: boolean;
}): Promise<{ changed: boolean; ids: number[] }> {
  const hash = createHash("sha256").update(opts.buf).digest("hex");
  const prev = await prisma.tenderFile.findFirst({
    where: { purchaseId: opts.purchaseId, OR: [{ url: opts.url ?? "__none__" }, { name: { startsWith: opts.name } }], status: { not: "replaced" } },
    orderBy: { version: "desc" },
  });
  if (prev && prev.hash === hash) return { changed: false, ids: [prev.id] };

  await fs.mkdir(STORE, { recursive: true });
  const stored = path.join(STORE, `${opts.purchaseId}-${hash.slice(0, 16)}${path.extname(opts.name)}`);
  await fs.writeFile(stored, opts.buf);

  const extracted = await extractAny(opts.buf, opts.name);
  const ids: number[] = [];
  const prevSiblings = prev
    ? await prisma.tenderFile.findMany({ where: { purchaseId: opts.purchaseId, hash: prev.hash, status: { not: "replaced" } } })
    : [];
  const prevText = prevSiblings.map((p) => p.text ?? "").join("\n");
  const version = prev ? prev.version + 1 : 1;
  if (prevSiblings.length) {
    await prisma.tenderFile.updateMany({ where: { id: { in: prevSiblings.map((p) => p.id) } }, data: { status: "replaced" } });
  }

  const newText = extracted.map((e) => e.pages.join("\n")).join("\n");
  for (const e of extracted) {
    const text = e.pages.join("\n");
    const row = await prisma.tenderFile.create({
      data: {
        purchaseId: opts.purchaseId,
        lotId: opts.lotId ?? null,
        name: e.name,
        url: opts.url ?? null,
        storedPath: stored,
        hash,
        version,
        text: text.slice(0, 500_000),
        pagesJson: JSON.stringify(e.pages),
        ocrQuality: e.quality,
        status: e.error && !text.trim() ? "error" : opts.manual ? "manual" : "ok",
        error: e.error ?? null,
        diff: prev ? lineDiff(prevText, newText) : null,
      },
    });
    ids.push(row.id);
  }
  return { changed: true, ids };
}
