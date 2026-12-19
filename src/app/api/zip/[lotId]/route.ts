// ZIP с подходящими документами компании и описью (H-8). Файлы читаются из папки, папка не изменяется.
import { promises as fs } from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { currentUser } from "@/lib/auth";
import { prisma, parseJson } from "@/lib/db";
import { MATCH_STATUSES, type MatchStatus } from "@/core/types";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ lotId: string }> }) {
  if (!(await currentUser())) return new Response("Требуется вход", { status: 401 });
  const { lotId } = await params;
  const lot = await prisma.lot.findUnique({ where: { id: Number(lotId) }, include: { purchase: true, requirements: { include: { match: true } } } });
  if (!lot) return new Response("Не найдено", { status: 404 });

  const zip = new JSZip();
  const inventory: string[] = [`Опись документов для закупки ${lot.purchase.number}: ${lot.title}`, ""];
  const added = new Set<number>();
  let n = 0;
  for (const r of lot.requirements) {
    const st = (r.match?.manualStatus ?? r.match?.status) as MatchStatus | undefined;
    const ids = parseJson<number[]>(r.match?.docIds, []);
    if (st !== "have" || !ids.length) {
      inventory.push(`- ${r.title}: ${st ? MATCH_STATUSES[st] : "не сопоставлено"} (документ не приложен)`);
      continue;
    }
    for (const id of ids) {
      if (added.has(id)) continue;
      const d = await prisma.companyDoc.findUnique({ where: { id } });
      if (!d || d.deleted) continue;
      try {
        const buf = await fs.readFile(d.path);
        n++;
        const name = `${String(n).padStart(2, "0")}_${path.basename(d.path)}`;
        zip.file(name, buf);
        added.add(id);
        inventory.push(`${n}. ${name} - для требования «${r.title}»`);
      } catch {
        inventory.push(`- ${r.title}: файл ${d.path} недоступен`);
      }
    }
  }
  zip.file("00_Опись.txt", inventory.join("\r\n"));
  const buf = await zip.generateAsync({ type: "uint8array" });
  return new Response(buf as unknown as BodyInit, {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`Документы_${lot.purchase.number}.zip`)}` },
  });
}
