import * as XLSX from "xlsx";
import { currentUser } from "@/lib/auth";
import { prisma, parseJson } from "@/lib/db";
import { MATCH_STATUSES, REQUIREMENT_TYPES, VERDICTS, type MatchStatus, type RequirementType, type Verdict } from "@/core/types";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return new Response("Требуется вход", { status: 401 });
  const { id } = await params;
  const lot = await prisma.lot.findUnique({ where: { id: Number(id) }, include: { purchase: true, requirements: { include: { match: true } } } });
  if (!lot) return new Response("Не найдено", { status: 404 });
  const docs = await prisma.companyDoc.findMany({ select: { id: true, title: true, path: true } });
  const byId = new Map(docs.map((d) => [d.id, d.title ?? d.path]));
  const rows = lot.requirements.map((r) => {
    const st = (r.match?.manualStatus ?? r.match?.status) as MatchStatus | undefined;
    return {
      "Требование": r.title,
      "Тип": REQUIREMENT_TYPES[r.type as RequirementType] ?? r.type,
      "Обязательное": r.mandatory ? "да" : "нет",
      "Цитата": r.quote,
      "Файл": r.fileName ?? "",
      "Страница": r.page ?? "",
      "Наш документ": parseJson<number[]>(r.match?.docIds, []).map((d) => byId.get(d)).join("; "),
      "Статус": st ? MATCH_STATUSES[st] : "",
      "Объяснение": r.match?.explanation ?? "",
      "Изменил вручную": r.match?.manualStatus ? `${r.match.changedBy} ${r.match.changedAt?.toISOString() ?? ""}` : "",
    };
  });
  const wb = XLSX.utils.book_new();
  const head = [[`${lot.purchase.number}: ${lot.title}`], [`Итог: ${lot.verdict ? VERDICTS[lot.verdict as Verdict] : "-"}`], [lot.verdictReason ?? ""], []];
  const ws = XLSX.utils.aoa_to_sheet(head);
  XLSX.utils.sheet_add_json(ws, rows, { origin: "A5" });
  XLSX.utils.book_append_sheet(wb, ws, "Соответствие");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`Соответствие_${lot.purchase.number}.xlsx`)}`,
    },
  });
}
