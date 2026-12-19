import { Badge } from "./ui";
import { DOC_STATUSES, DOC_STATUS_TONE, MATCH_STATUSES, MATCH_TONE, VERDICTS, VERDICT_TONE, type DocStatus, type MatchStatus, type Verdict } from "@/core/types";

export function VerdictBadge({ v, title }: { v: string | null | undefined; title?: string }) {
  if (!v || !(v in VERDICTS)) return <Badge tone="gray">Не проанализирован</Badge>;
  return <Badge tone={VERDICT_TONE[v as Verdict]} title={title}>{VERDICTS[v as Verdict]}</Badge>;
}

export function MatchBadge({ s, manual }: { s: string | null | undefined; manual?: boolean }) {
  if (!s || !(s in MATCH_STATUSES)) return <Badge tone="gray">Не сопоставлено</Badge>;
  return <Badge tone={MATCH_TONE[s as MatchStatus]}>{MATCH_STATUSES[s as MatchStatus]}{manual ? " (вручную)" : ""}</Badge>;
}

export function DocStatusBadge({ s }: { s: string }) {
  return <Badge tone={DOC_STATUS_TONE[s as DocStatus] ?? "gray"}>{DOC_STATUSES[s as DocStatus] ?? s}</Badge>;
}

export function RelevanceBadge({ r, score }: { r: string; score: number }) {
  if (r === "match") return <Badge tone="green">Подходит · {score}</Badge>;
  if (r === "review") return <Badge tone="yellow">На проверку · {score}</Badge>;
  return <Badge tone="gray">Не подходит · {score}</Badge>;
}
