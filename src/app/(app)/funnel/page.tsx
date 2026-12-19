import Link from "next/link";
import { prisma } from "@/lib/db";
import { fmtMoney, timeLeft } from "@/lib/format";
import { STAGES } from "@/core/types";
import { Flash, PageHeader } from "@/components/ui";
import { VerdictBadge } from "@/components/badges";
import { setStageAction } from "../../actions";

export default async function FunnelPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const lots = await prisma.lot.findMany({ where: { relevance: "match" }, include: { purchase: true, assignee: true }, orderBy: { updatedAt: "desc" } });
  return (
    <div>
      <PageHeader title="Воронка" subtitle="Новый → Изучаем → Собираем документы → Готовим заявку → Подана → Выиграли / Проиграли / Отказались" />
      <Flash msg={msg} />
      <div className="flex gap-3 overflow-x-auto pb-4">
        {STAGES.map((stage) => {
          const items = lots.filter((l) => l.stage === stage);
          return (
            <div key={stage} className="w-72 shrink-0">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="text-sm font-semibold text-gray-800">{stage}</span>
                <span className="rounded-full bg-gray-200 px-2 text-xs">{items.length}</span>
              </div>
              <div className="space-y-2">
                {items.map((l) => (
                  <div key={l.id} className="card p-3">
                    <Link href={`/lots/${l.id}`} className="text-sm font-medium text-gray-900 hover:text-brand-light">{l.title}</Link>
                    <div className="mt-1 text-xs text-gray-500">{l.purchase.number} · {fmtMoney(l.amount)} · {timeLeft(l.purchase.acceptEnd)}</div>
                    <div className="mt-1 text-xs text-gray-500">{l.assignee ? `Ответственный: ${l.assignee.name}` : "Без ответственного"}</div>
                    {l.verdict && <div className="mt-2"><VerdictBadge v={l.verdict} /></div>}
                    <form action={setStageAction} className="mt-2 flex gap-1">
                      <input type="hidden" name="lotId" value={l.id} />
                      <input type="hidden" name="back" value="/funnel" />
                      <select name="stage" defaultValue={l.stage} className="input py-1 text-xs">{STAGES.map((s) => <option key={s}>{s}</option>)}</select>
                      <button className="btn-secondary py-1 text-xs">→</button>
                    </form>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
