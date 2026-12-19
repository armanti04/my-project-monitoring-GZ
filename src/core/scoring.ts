import { containsPhrase, normalize } from "./text";

export interface KeywordRule {
  kind: "code" | "ru" | "kk" | "minus";
  value: string;
  weight: number;
}

export interface ScoringConfig {
  keywords: KeywordRule[];
  /** Балл, с которого закупка считается подходящей. */
  threshold: number;
  /** Балл, с которого закупка отправляется «На проверку». */
  reviewThreshold: number;
}

export interface ScoreResult {
  score: number;
  reasons: string[];
  relevance: "match" | "review" | "reject";
}

export const DEFAULT_KEYWORDS: KeywordRule[] = [
  { kind: "code", value: "61104", weight: 60 },
  { kind: "ru", value: "доступ к интернету", weight: 50 },
  { kind: "ru", value: "услуги интернет", weight: 50 },
  { kind: "ru", value: "широкополосный доступ", weight: 50 },
  { kind: "ru", value: "спутниковый интернет", weight: 50 },
  { kind: "ru", value: "выделенный канал", weight: 35 },
  { kind: "ru", value: "канал связи", weight: 30 },
  { kind: "ru", value: "передача данных", weight: 30 },
  { kind: "ru", value: "ВОЛС", weight: 30 },
  { kind: "ru", value: "IP-транзит", weight: 35 },
  { kind: "ru", value: "VPN", weight: 25 },
  { kind: "ru", value: "L2/L3", weight: 25 },
  { kind: "kk", value: "интернетке қолжетімділік", weight: 50 },
  { kind: "kk", value: "интернет қызметтері", weight: 50 },
  { kind: "kk", value: "байланыс арнасы", weight: 30 },
  { kind: "kk", value: "деректерді беру", weight: 30 },
  { kind: "minus", value: "интернет-магазин", weight: 70 },
  { kind: "minus", value: "интернет-реклама", weight: 70 },
  { kind: "minus", value: "разработка сайта", weight: 70 },
  { kind: "minus", value: "интернет-портал", weight: 70 },
  { kind: "minus", value: "подписка на издание", weight: 70 },
  { kind: "minus", value: "обучение", weight: 70 },
];

export const DEFAULT_SCORING: ScoringConfig = { keywords: DEFAULT_KEYWORDS, threshold: 50, reviewThreshold: 25 };

const KIND_LABEL = { ru: "слово", kk: "слово (каз.)", code: "код", minus: "минус-слово" } as const;

/** Балл 0-100 по коду ЕНС ТРУ/КТРУ, ключевым словам и минус-словам, с причинами (S-2, S-3). */
export function scoreLot(
  lot: { title: string; description?: string | null; code?: string | null },
  cfg: ScoringConfig = DEFAULT_SCORING,
): ScoreResult {
  const text = `${lot.title ?? ""} ${lot.description ?? ""}`;
  const code = normalize(lot.code ?? "").replace(/[^\d.]/g, "");
  let score = 0;
  const reasons: string[] = [];

  for (const k of cfg.keywords) {
    if (k.kind === "code") {
      const prefix = k.value.replace(/[^\d.]/g, "");
      if (prefix && code.startsWith(prefix)) {
        score += k.weight;
        reasons.push(`+${k.weight}: ${KIND_LABEL.code} ЕНС ТРУ начинается с ${k.value}`);
      }
    } else if (containsPhrase(text, k.value)) {
      if (k.kind === "minus") {
        score -= k.weight;
        reasons.push(`−${k.weight}: ${KIND_LABEL.minus} «${k.value}»`);
      } else {
        score += k.weight;
        reasons.push(`+${k.weight}: ${KIND_LABEL[k.kind]} «${k.value}»`);
      }
    }
  }

  score = Math.max(0, Math.min(100, score));
  const relevance = score >= cfg.threshold ? "match" : score >= cfg.reviewThreshold ? "review" : "reject";
  if (reasons.length === 0) reasons.push("Нет совпадений по кодам и ключевым словам");
  return { score, reasons, relevance };
}
