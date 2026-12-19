import * as XLSX from "xlsx";
import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { fmtDateTime } from "@/lib/format";
import { VERDICTS, type Verdict } from "@/core/types";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await currentUser())) return new Response("Требуется вход", { status: 401 });
  const lots = await prisma.lot.findMany({ where: { relevance: { in: ["match", "review"] } }, include: { purchase: true, assignee: true }, orderBy: { createdAt: "desc" } });
  const rows = lots.map((l) => ({
    "Номер закупки": l.purchase.number,
    "Лот": l.lotNumber,
    "Наименование": l.title,
    "Заказчик": l.purchase.customerName ?? "",
    "Регион": l.region ?? "",
    "Сумма, тг": l.amount ?? "",
    "Способ": l.purchase.method ?? "",
    "Окончание приёма (Алматы)": fmtDateTime(l.purchase.acceptEnd),
    "Балл": l.score,
    "Отбор": l.relevance === "match" ? "Подходит" : "На проверку",
    "Итог": l.verdict ? VERDICTS[l.verdict as Verdict] : "",
    "Почему": l.verdictReason ?? "",
    "Этап": l.stage,
    "Ответственный": l.assignee?.name ?? "",
    "Ссылка": l.purchase.url ?? "",
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Закупки");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent("Закупки.xlsx")}`,
    },
  });
}
