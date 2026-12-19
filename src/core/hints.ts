// Расчёт, успевает ли компания получить документ до окончания приёма (H-3).
import { DAY_MS } from "./text";
import type { HintInfo } from "./types";

export interface Feasibility {
  known: boolean;
  feasible: boolean;
  /** Крайняя дата обращения за документом. */
  latestStart: Date | null;
  daysLeft: number | null;
  text: string;
}

const fmt = (d: Date) => d.toLocaleDateString("ru-RU", { timeZone: "Asia/Almaty" });

/** Запас в днях на подготовку заявки после получения документа. */
export const BUFFER_DAYS = 1;

export function feasibility(hint: HintInfo | null | undefined, deadline: Date | null, now = new Date()): Feasibility {
  if (!hint) return { known: false, feasible: false, latestStart: null, daysLeft: null, text: "Порядок получения неизвестен: в справочнике нет подсказки. Уточните вручную." };
  if (!hint.obtainable) return { known: true, feasible: false, latestStart: null, daysLeft: null, text: "Быстро получить нельзя: требование выполняется только накопленной историей компании." };
  if (hint.durationDays == null) return { known: false, feasible: false, latestStart: null, daysLeft: null, text: "Срок получения неизвестен - оцените вручную." };
  if (!deadline) return { known: false, feasible: false, latestStart: null, daysLeft: null, text: `Срок получения около ${hint.durationDays} дн., но дата окончания приёма неизвестна.` };
  const latestStart = new Date(deadline.getTime() - (hint.durationDays + BUFFER_DAYS) * DAY_MS);
  const daysLeft = Math.floor((latestStart.getTime() - now.getTime()) / DAY_MS);
  const feasible = latestStart.getTime() >= now.getTime();
  return {
    known: true,
    feasible,
    latestStart,
    daysLeft,
    text: feasible
      ? `Успеваем: обратиться не позднее ${fmt(latestStart)} (срок получения около ${hint.durationDays} дн.).`
      : `Не успеваем: нужно около ${hint.durationDays} дн., крайняя дата обращения была ${fmt(latestStart)}.`,
  };
}
