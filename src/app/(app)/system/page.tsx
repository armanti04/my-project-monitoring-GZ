import { Play } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { getSettings, getState } from "@/lib/settings";
import { fmtDateTime } from "@/lib/format";
import { Badge, Card, Flash, PageHeader } from "@/components/ui";
import { EVENT_LABELS } from "@/services/events";
import { runCollectNowAction } from "../../actions";

export default async function SystemPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  await requireAdmin();
  const { msg } = await searchParams;
  const [s, heartbeat, lastOk, lastErr, lastStats, jobs, events, counts] = await Promise.all([
    getSettings(),
    getState<string | null>("workerHeartbeat", null),
    getState<string | null>("lastCollectOk", null),
    getState<{ at: string; message: string } | null>("lastCollectError", null),
    getState<Record<string, unknown> | null>("lastCollectStats", null),
    prisma.job.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.event.findMany({ orderBy: { createdAt: "desc" }, take: 40 }),
    Promise.all([prisma.purchase.count(), prisma.lot.count(), prisma.companyDoc.count({ where: { deleted: false } }), prisma.tenderFile.count({ where: { status: "error" } })]),
  ]);
  const workerAlive = heartbeat && Date.now() - new Date(heartbeat).getTime() < 2 * 60_000;
  return (
    <div className="space-y-6">
      <PageHeader title="Состояние системы" actions={<form action={runCollectNowAction}><input type="hidden" name="back" value="/system" /><button className="btn-primary"><Play size={16} /> Запустить сбор сейчас</button></form>} />
      <Flash msg={msg} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card title="Фоновый процесс">{workerAlive ? <Badge tone="green">Работает</Badge> : <Badge tone="red">Не отвечает</Badge>}<div className="mt-1 text-xs text-gray-500">Последний сигнал: {fmtDateTime(heartbeat)}</div></Card>
        <Card title="Сбор с портала">{s.collectEnabled ? <Badge tone="green">Включён, каждые {s.collectIntervalMinutes} мин</Badge> : <Badge tone="gray">Выключен</Badge>}<div className="mt-1 text-xs text-gray-500">Последний успешный: {fmtDateTime(lastOk)}</div></Card>
        <Card title="Последняя ошибка">{lastErr ? <><div className="text-sm text-red-700">{lastErr.message}</div><div className="text-xs text-gray-500">{fmtDateTime(lastErr.at)}</div></> : <span className="text-sm text-gray-500">Нет</span>}</Card>
        <Card title="Данные"><div className="text-sm">Закупок: {counts[0]} · лотов: {counts[1]}<br />Документов компании: {counts[2]}<br />Файлов с ошибкой чтения: {counts[3]}</div></Card>
      </div>
      {lastStats && <Card title="Последний проход сбора"><pre className="text-xs">{JSON.stringify(lastStats, null, 2)}</pre></Card>}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Очередь задач">
          <table className="table">
            <thead><tr><th>Задача</th><th>Состояние</th><th>Создана</th><th>Результат</th></tr></thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id}>
                  <td className="text-xs">{j.type}<div className="text-gray-400">{j.key}</div></td>
                  <td><Badge tone={j.status === "done" ? "green" : j.status === "error" ? "red" : j.status === "running" ? "blue" : "gray"}>{j.status}</Badge></td>
                  <td className="text-xs">{fmtDateTime(j.createdAt)}</td>
                  <td className="max-w-xs break-words text-xs">{j.error ?? j.result ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="События и уведомления">
          <ul className="space-y-2 text-sm">
            {events.map((e) => (
              <li key={e.id}>
                <div className="text-xs text-gray-500">{fmtDateTime(e.createdAt)} · {EVENT_LABELS[e.type] ?? e.type} · {!e.notify ? "без уведомления" : e.sentAt ? `обработано ${fmtDateTime(e.sentAt)}` : "ожидает отправки"}{e.sendError ? ` · ${e.sendError}` : ""}</div>
                <div>{e.title}</div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
