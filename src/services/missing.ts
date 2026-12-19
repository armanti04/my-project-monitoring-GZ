// Недостающие документы по всем закупкам в работе (H-6): где нужен и какой откроет больше закупок.
import { prisma } from "@/lib/db";
import { feasibility, type Feasibility } from "@/core/hints";
import type { HintInfo, MatchStatus } from "@/core/types";
import { loadHints } from "./analysis";

export const ACTIVE_STAGES = ["Новый", "Изучаем", "Собираем документы", "Готовим заявку"];
const BLOCKING: MatchStatus[] = ["missing", "expired", "partial"];

export interface MissingGroup {
  docType: string;
  title: string;
  hint: HintInfo | null;
  lots: { id: number; number: string; title: string; acceptEnd: Date | null; status: MatchStatus; f: Feasibility }[];
  /** Сколько закупок станут доступны, если получить только этот документ. */
  unlocks: number;
  earliest: Date | null;
}

export async function aggregateMissing(now = new Date()): Promise<MissingGroup[]> {
  const lots = await prisma.lot.findMany({
    where: { relevance: "match", stage: { in: ACTIVE_STAGES }, purchase: { OR: [{ acceptEnd: null }, { acceptEnd: { gt: now } }] } },
    include: { purchase: true, requirements: { where: { mandatory: true }, include: { match: true } } },
  });
  const hints = await loadHints();
  const groups = new Map<string, MissingGroup>();

  for (const lot of lots) {
    const blockers = new Set<string>();
    for (const r of lot.requirements) {
      const st = (r.match?.manualStatus ?? r.match?.status) as MatchStatus | undefined;
      if (!st || !BLOCKING.includes(st)) continue;
      const key = r.match?.docType ?? `req:${r.type}`;
      blockers.add(key);
      const hint = hints.get(key) ?? null;
      const g = groups.get(key) ?? { docType: key, title: hint?.title ?? r.title, hint, lots: [], unlocks: 0, earliest: null };
      const f = feasibility(hint, lot.purchase.acceptEnd, now);
      g.lots.push({ id: lot.id, number: lot.purchase.number, title: lot.title, acceptEnd: lot.purchase.acceptEnd, status: st, f });
      if (f.latestStart && (!g.earliest || f.latestStart < g.earliest)) g.earliest = f.latestStart;
      groups.set(key, g);
    }
    const reviewLeft = lot.requirements.some((r) => (r.match?.manualStatus ?? r.match?.status) === "review");
    if (blockers.size === 1 && !reviewLeft) groups.get([...blockers][0])!.unlocks++;
  }
  return [...groups.values()].sort((a, b) => b.unlocks - a.unlocks || b.lots.length - a.lots.length);
}
