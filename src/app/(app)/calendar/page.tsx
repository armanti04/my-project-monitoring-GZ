import Link from "next/link";
import { prisma } from "@/lib/db";
import { dayKey } from "@/lib/format";
import { DAY_MS } from "@/core/text";
import { Card, PageHeader } from "@/components/ui";
import { MonthCalendar, type CalEvent } from "@/components/Calendar";
import { ACTIVE_STAGES, aggregateMissing } from "@/services/missing";

const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const [cy, cm] = (m && /^\d{4}-\d{2}$/.test(m) ? m : dayKey(new Date()).slice(0, 7)).split("-").map(Number);
  const now = new Date();
  const [lots, tasks, missing] = await Promise.all([
    prisma.lot.findMany({ where: { relevance: "match", stage: { in: ACTIVE_STAGES }, purchase: { acceptEnd: { not: null } } }, include: { purchase: true } }),
    prisma.task.findMany({ where: { state: "open", dueDate: { not: null } } }),
    aggregateMissing(now),
  ]);
  const events: CalEvent[] = [
    ...lots.map((l) => ({ date: l.purchase.acceptEnd!, label: `⏰ ${l.title}`, href: `/lots/${l.id}`, tone: (l.purchase.acceptEnd!.getTime() - now.getTime() < 7 * DAY_MS ? "red" : "blue") as CalEvent["tone"] })),
    ...tasks.map((t) => ({ date: t.dueDate!, label: `✓ ${t.title}`, href: t.lotId ? `/lots/${t.lotId}` : "/missing", tone: "green" as const })),
    ...missing.flatMap((g) => g.lots.filter((l) => l.f.latestStart && l.f.feasible).map((l) => ({ date: l.f.latestStart!, label: `📄 Заказать: ${g.title}`, href: `/lots/${l.id}`, tone: "yellow" as const }))),
  ];
  const prev = cm === 1 ? `${cy - 1}-12` : `${cy}-${String(cm - 1).padStart(2, "0")}`;
  const next = cm === 12 ? `${cy + 1}-01` : `${cy}-${String(cm + 1).padStart(2, "0")}`;
  return (
    <div>
      <PageHeader title="Календарь сроков" subtitle="Окончание приёма заявок (синий, красный - меньше недели), крайние даты заказа документов (жёлтый), задачи (зелёный). Время - Алматы."
        actions={<><Link className="btn-secondary" href={`/calendar?m=${prev}`}>←</Link><span className="btn-secondary pointer-events-none">{MONTHS[cm - 1]} {cy}</span><Link className="btn-secondary" href={`/calendar?m=${next}`}>→</Link></>} />
      <Card><MonthCalendar year={cy} month={cm - 1} events={events} /></Card>
    </div>
  );
}
