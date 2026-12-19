import Link from "next/link";
import { prisma } from "@/lib/db";
import { fmtDate, fmtMoney } from "@/lib/format";
import { Badge, Card, PageHeader, StatCard } from "@/components/ui";
import { Archive, CircleCheck, Clock, Award } from "lucide-react";

const FINAL = ["Подана", "Выиграли", "Проиграли", "Отказались"];
const TONE = { Подана: "blue", Выиграли: "green", Проиграли: "red", Отказались: "gray" } as const;

export default async function HistoryPage() {
  const lots = await prisma.lot.findMany({ where: { stage: { in: FINAL } }, include: { purchase: true }, orderBy: { updatedAt: "desc" } });
  const count = (s: string) => lots.filter((l) => l.stage === s).length;
  const won = lots.filter((l) => l.stage === "Выиграли");
  const decided = count("Выиграли") + count("Проиграли");
  return (
    <div className="space-y-6">
      <PageHeader title="История участия" subtitle="Поданные заявки и результаты" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Подано, ждём итогов" value={count("Подана")} icon={<Clock size={18} />} />
        <StatCard label="Выиграли" value={count("Выиграли")} tone="green" icon={<Award size={18} />} hint={fmtMoney(won.reduce((s, l) => s + (l.amount ?? 0), 0))} />
        <StatCard label="Доля побед" value={decided ? `${Math.round((count("Выиграли") / decided) * 100)}%` : "-"} tone="blue" icon={<CircleCheck size={18} />} />
        <StatCard label="Отказались" value={count("Отказались")} tone="gray" icon={<Archive size={18} />} />
      </div>
      <Card>
        <table className="table">
          <thead><tr><th>Закупка</th><th>Заказчик</th><th className="text-right">Сумма</th><th>Опубликована</th><th>Результат</th></tr></thead>
          <tbody>
            {lots.map((l) => (
              <tr key={l.id}>
                <td><Link className="link" href={`/lots/${l.id}`}>{l.title}</Link><div className="text-xs text-gray-500">{l.purchase.number}</div></td>
                <td className="text-xs">{l.purchase.customerName}</td>
                <td className="text-right">{fmtMoney(l.amount)}</td>
                <td className="text-xs">{fmtDate(l.purchase.publishedAt)}</td>
                <td><Badge tone={TONE[l.stage as keyof typeof TONE]}>{l.stage}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
