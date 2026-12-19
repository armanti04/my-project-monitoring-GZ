// Отображение в часовом поясе Asia/Almaty; хранение - UTC.
const TZ = "Asia/Almaty";

export function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "-";
  return new Date(d).toLocaleDateString("ru-RU", { timeZone: TZ });
}

export function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return "-";
  return new Date(d).toLocaleString("ru-RU", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function fmtMoney(n: number | null | undefined): string {
  if (n == null) return "-";
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(n) + " ₸";
}

export function timeLeft(d: Date | string | null | undefined, now = new Date()): string {
  if (!d) return "срок неизвестен";
  const ms = new Date(d).getTime() - now.getTime();
  if (ms <= 0) return "приём окончен";
  const h = Math.floor(ms / 3600_000);
  if (h < 48) return `${h} ч`;
  return `${Math.floor(h / 24)} дн`;
}

/** Ключ месяца в Алматы: 2026-12 */
export function monthKey(d: Date): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" }).format(d);
  return p.slice(0, 7);
}

export function dayKey(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
