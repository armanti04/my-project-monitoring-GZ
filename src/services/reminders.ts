// Напоминания: сроки приёма (3 дня, 1 день, 3 часа), последний день заказа документа, истечение документов (60/30/7), отсутствие обновлений.
import { prisma, parseJson } from "@/lib/db";
import { getSettings, getState } from "@/lib/settings";
import { feasibility } from "@/core/hints";
import { DAY_MS } from "@/core/text";
import { DOC_TYPES, type DocType } from "@/core/types";
import { dayKey, fmtDate, fmtDateTime } from "@/lib/format";
import { loadHints } from "./analysis";
import { createEvent } from "./events";

const ACTIVE_STAGES = ["Новый", "Изучаем", "Собираем документы", "Готовим заявку"];

export async function checkReminders(now = new Date()) {
  const lots = await prisma.lot.findMany({
    where: { relevance: "match", stage: { in: ACTIVE_STAGES }, purchase: { acceptEnd: { gt: now } } },
    include: { purchase: true, requirements: { include: { match: true } } },
  });
  const hints = await loadHints();

  for (const lot of lots) {
    const end = lot.purchase.acceptEnd!;
    const left = end.getTime() - now.getTime();
    for (const [label, ms] of [["3 дня", 3 * DAY_MS], ["1 день", DAY_MS], ["3 часа", 3 * 3600_000]] as const) {
      if (left <= ms) {
        await createEvent({
          key: `deadline:${lot.id}:${end.toISOString()}:${label}`, objectType: "lot", objectId: lot.id, type: "deadline",
          title: `До окончания приёма меньше ${label}: ${lot.purchase.number} «${lot.title}» (${fmtDateTime(end)})`,
        });
      }
    }
    for (const r of lot.requirements) {
      const st = r.match?.manualStatus ?? r.match?.status;
      if (!r.mandatory || !r.match?.docType || !st || !["missing", "expired", "partial"].includes(st)) continue;
      const f = feasibility(hints.get(r.match.docType), end, now);
      if (f.known && f.feasible && f.latestStart && dayKey(f.latestStart) === dayKey(now)) {
        await createEvent({
          key: `last_order_day:${lot.id}:${r.match.docType}:${dayKey(f.latestStart)}`, objectType: "lot", objectId: lot.id, type: "last_order_day",
          title: `Сегодня последний день заказать «${hints.get(r.match.docType)?.title ?? r.title}» для ${lot.purchase.number}`,
        });
      }
    }
  }

  const s = await getSettings();
  const docs = await prisma.companyDoc.findMany({ where: { deleted: false } });
  for (const d of docs) {
    const m = parseJson<Record<string, unknown>>(d.manual, {});
    const until = "validUntil" in m ? (m.validUntil ? new Date(m.validUntil as string) : null) : d.validUntil;
    if (!until || d.perpetual) continue;
    const days = Math.ceil((until.getTime() - now.getTime()) / DAY_MS);
    for (const threshold of [60, 30, 7]) {
      if (days <= threshold && days >= 0) {
        const affected = await lotsUsingDocType(((m.type as string) ?? d.type) as DocType);
        await createEvent({
          key: `doc_expiring:${d.id}:${until.toISOString()}:${threshold}`, objectType: "doc", objectId: d.id, type: "doc_expiring",
          title: `Документ «${d.title ?? DOC_TYPES[d.type as DocType]}» истекает ${fmtDate(until)} (через ${days} дн.)`,
          newValue: affected.length ? `Затрагивает закупки: ${affected.join(", ")}` : null,
        });
        break;
      }
    }
  }

  // Нет обновлений больше 3 часов (при включённом сборе).
  if (s.collectEnabled) {
    const last = await getState<string | null>("lastCollectOk", null);
    if (!last || now.getTime() - new Date(last).getTime() > 3 * 3600_000) {
      await createEvent({
        key: `stale:${now.toISOString().slice(0, 10)}:${Math.floor(now.getUTCHours() / 3)}`, objectType: "system", type: "stale",
        title: `Нет обновлений с портала больше 3 часов (последнее успешное: ${last ? fmtDateTime(last) : "никогда"})`,
      });
    }
  }
}

export async function lotsUsingDocType(type: DocType): Promise<string[]> {
  const typeMap: Partial<Record<DocType, string>> = { contract: "experience", act: "experience" };
  const key = typeMap[type] ?? type;
  const matches = await prisma.match.findMany({
    where: { docType: key, requirement: { lot: { stage: { in: ACTIVE_STAGES }, relevance: "match" } } },
    include: { requirement: { include: { lot: { include: { purchase: true } } } } },
  });
  return [...new Set(matches.map((m) => m.requirement.lot.purchase.number))];
}

/** Ежедневная сводка (P2). */
export async function dailyDigest(now = new Date()) {
  const since = new Date(now.getTime() - DAY_MS);
  const [newLots, soon] = await Promise.all([
    prisma.lot.count({ where: { relevance: "match", createdAt: { gte: since } } }),
    prisma.lot.count({ where: { relevance: "match", stage: { in: ACTIVE_STAGES }, purchase: { acceptEnd: { gt: now, lt: new Date(now.getTime() + 7 * DAY_MS) } } } }),
  ]);
  await createEvent({
    key: `digest:${dayKey(now)}`, objectType: "system", type: "digest",
    title: `Сводка за ${fmtDate(now)}: новых подходящих закупок ${newLots}, сроков на этой неделе ${soon}`,
  });
}
