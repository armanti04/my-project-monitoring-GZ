import Link from "next/link";
import { fmtDateTime, fmtMoney, timeLeft } from "@/lib/format";
import { RelevanceBadge, VerdictBadge } from "./badges";
import { Empty } from "./ui";

export interface LotRow {
  id: number;
  title: string;
  amount: number | null;
  region: string | null;
  score: number;
  relevance: string;
  verdict: string | null;
  stage: string;
  scoreReasons: string;
  purchase: { number: string; customerName: string | null; acceptEnd: Date | null; method: string | null };
}

export function LotsTable({ lots }: { lots: LotRow[] }) {
  if (!lots.length) return <Empty>Закупки не найдены</Empty>;
  return (
    <div className="card overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>Закупка</th>
            <th>Заказчик / регион</th>
            <th className="text-right">Сумма</th>
            <th>Окончание приёма</th>
            <th>Отбор</th>
            <th>Итог</th>
            <th>Этап</th>
          </tr>
        </thead>
        <tbody>
          {lots.map((l) => (
            <tr key={l.id} className="hover:bg-gray-50">
              <td className="max-w-sm">
                <Link href={`/lots/${l.id}`} className="font-medium text-gray-900 hover:text-brand-light">{l.title}</Link>
                <div className="text-xs text-gray-500">{l.purchase.number} · {l.purchase.method ?? "-"}</div>
              </td>
              <td className="max-w-xs text-xs text-gray-600">{l.purchase.customerName ?? "-"}<div className="text-gray-400">{l.region ?? "регион не определён"}</div></td>
              <td className="whitespace-nowrap text-right">{fmtMoney(l.amount)}</td>
              <td className="whitespace-nowrap text-xs">{fmtDateTime(l.purchase.acceptEnd)}<div className="text-gray-500">{timeLeft(l.purchase.acceptEnd)}</div></td>
              <td><span title={JSON.parse(l.scoreReasons).join("\n")}><RelevanceBadge r={l.relevance} score={l.score} /></span></td>
              <td>{l.relevance !== "reject" ? <VerdictBadge v={l.verdict} /> : <span className="text-xs text-gray-400">-</span>}</td>
              <td className="whitespace-nowrap text-xs text-gray-600">{l.stage}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
