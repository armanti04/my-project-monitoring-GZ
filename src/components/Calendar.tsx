import clsx from "clsx";
import Link from "next/link";
import { dayKey } from "@/lib/format";

export interface CalEvent {
  date: Date;
  label: string;
  href?: string;
  tone: "red" | "blue" | "yellow" | "green";
}

const TONE = { red: "bg-red-100 text-red-800", blue: "bg-blue-100 text-blue-800", yellow: "bg-amber-100 text-amber-800", green: "bg-green-100 text-green-800" };
const WD = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

/** Месячный календарь в часовом поясе Алматы. */
export function MonthCalendar({ year, month, events, compact }: { year: number; month: number; events: CalEvent[]; compact?: boolean }) {
  const first = new Date(Date.UTC(year, month, 1));
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const offset = (first.getUTCDay() + 6) % 7;
  const today = dayKey(new Date());
  const byDay = new Map<string, CalEvent[]>();
  for (const e of events) {
    const k = dayKey(e.date);
    byDay.set(k, [...(byDay.get(k) ?? []), e]);
  }
  const cells = Array.from({ length: Math.ceil((offset + daysInMonth) / 7) * 7 }, (_, i) => i - offset + 1);
  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-gray-500">{WD.map((d) => <div key={d}>{d}</div>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((d, i) => {
          if (d < 1 || d > daysInMonth) return <div key={i} />;
          const k = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          const evs = byDay.get(k) ?? [];
          return (
            <div key={i} className={clsx("rounded-md border p-1", compact ? "min-h-[42px]" : "min-h-[90px]", k === today ? "border-brand-light bg-blue-50" : "border-gray-100 bg-white")}>
              <div className="text-[11px] text-gray-500">{d}</div>
              {compact ? (
                evs.length > 0 && <div className={clsx("mt-0.5 rounded px-1 text-[10px] font-medium", TONE[evs[0].tone])}>{evs.length} срок{evs.length > 1 ? "а" : ""}</div>
              ) : (
                evs.map((e, j) => (
                  <Link key={j} href={e.href ?? "#"} className={clsx("mt-0.5 block truncate rounded px-1 text-[11px]", TONE[e.tone])} title={e.label}>{e.label}</Link>
                ))
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
