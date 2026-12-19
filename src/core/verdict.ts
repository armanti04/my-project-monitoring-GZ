// Итог по лоту. Порядок при нескольких подходящих итогах: Не проходим, Нужна проверка, Можно дополучить, Можно участвовать.
import { feasibility } from "./hints";
import type { HintInfo, MatchStatus, Verdict } from "./types";
import { MATCH_STATUSES } from "./types";

export interface VerdictItem {
  title: string;
  mandatory: boolean;
  status: MatchStatus;
  docType?: string | null;
}

const RANK: Record<Verdict, number> = { cannot: 4, review: 3, can_if: 2, can: 1 };

export function computeVerdict(
  items: VerdictItem[],
  hints: Map<string, HintInfo>,
  deadline: Date | null,
  now = new Date(),
): { verdict: Verdict; reason: string } {
  const reasons: { v: Verdict; text: string }[] = [];

  for (const it of items) {
    if (!it.mandatory) continue;
    if (it.status === "have" || it.status === "portal") continue;
    if (it.status === "review") {
      reasons.push({ v: "review", text: `«${it.title}»: нужна проверка человеком` });
      continue;
    }
    const hint = it.docType ? hints.get(it.docType) : undefined;
    const f = feasibility(hint, deadline, now);
    const v: Verdict = !f.known ? "review" : f.feasible ? "can_if" : "cannot";
    reasons.push({ v, text: `«${it.title}» (${MATCH_STATUSES[it.status]}): ${f.text}` });
  }

  if (!items.some((i) => i.mandatory)) {
    reasons.push({ v: "review", text: "Обязательные требования не извлечены - проверьте документацию вручную" });
  }
  if (reasons.length === 0) return { verdict: "can", reason: "Все обязательные требования подтверждены или проверяются порталом" };

  reasons.sort((a, b) => RANK[b.v] - RANK[a.v]);
  return { verdict: reasons[0].v, reason: reasons.map((r) => r.text).join("; ") };
}
