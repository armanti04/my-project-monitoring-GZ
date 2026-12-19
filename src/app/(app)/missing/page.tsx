import Link from "next/link";
import { prisma } from "@/lib/db";
import { dayKey, fmtDate } from "@/lib/format";
import { MATCH_STATUSES } from "@/core/types";
import { Badge, Card, Empty, Flash, PageHeader } from "@/components/ui";
import { aggregateMissing } from "@/services/missing";
import { createTaskAction, toggleTaskAction } from "../../actions";

export default async function MissingPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const [groups, tasks, users] = await Promise.all([
    aggregateMissing(),
    prisma.task.findMany({ include: { assignee: true, lot: { include: { purchase: true } } }, orderBy: [{ state: "desc" }, { dueDate: "asc" }] }),
    prisma.user.findMany({ where: { active: true } }),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title="Что получить" subtitle="Недостающие документы по всем закупкам в работе. Сверху - те, что откроют больше закупок." />
      <Flash msg={msg} />
      {groups.length === 0 ? <Empty>Недостающих документов нет</Empty> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {groups.map((g) => (
            <Card key={g.docType} title={g.title} action={<span className="text-xs text-gray-500">нужен в {g.lots.length} · откроет {g.unlocks}</span>}>
              {g.hint ? (
                <div className="mb-2 text-sm text-gray-700">
                  {g.hint.authority}{g.hint.url && <> · <a className="link" href={g.hint.url} target="_blank" rel="noreferrer">открыть</a></>}
                  <div className="text-xs text-gray-500">Срок: {g.hint.obtainable ? (g.hint.durationDays != null ? `около ${g.hint.durationDays} дн.` : "неизвестен") : "быстро получить нельзя"}{g.earliest ? ` · крайняя дата обращения: ${fmtDate(g.earliest)}` : ""}</div>
                </div>
              ) : <div className="mb-2 text-sm text-gray-600">Порядок получения неизвестен: подсказки в справочнике нет.</div>}
              <ul className="space-y-1 text-sm">
                {g.lots.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                    <Link className="link" href={`/lots/${l.id}`}>{l.number}: {l.title}</Link>
                    <span className="flex items-center gap-2 text-xs">
                      <Badge tone={l.status === "partial" ? "yellow" : "red"}>{MATCH_STATUSES[l.status]}</Badge>
                      <Badge tone={l.f.feasible ? "green" : l.f.known ? "red" : "gray"}>{l.f.feasible ? "Успеваем" : l.f.known ? "Не успеваем" : "Срок неизвестен"}</Badge>
                    </span>
                  </li>
                ))}
              </ul>
              <form action={createTaskAction} className="mt-3 flex flex-wrap items-end gap-2 border-t border-gray-100 pt-3">
                <input type="hidden" name="docType" value={g.docType} />
                <input type="hidden" name="title" value={`Получить: ${g.title}`} />
                <div><label className="label">Ответственный</label><select className="input py-1" name="assigneeId"><option value="">-</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
                <div><label className="label">Срок</label><input className="input py-1" type="date" name="dueDate" defaultValue={g.earliest ? dayKey(g.earliest) : ""} /></div>
                <button className="btn-primary py-1.5">Создать задачу</button>
              </form>
            </Card>
          ))}
        </div>
      )}
      <Card title="Задачи">
        {tasks.length === 0 ? <div className="text-sm text-gray-500">Задач нет</div> : (
          <table className="table">
            <thead><tr><th>Задача</th><th>Закупка</th><th>Ответственный</th><th>Срок</th><th>Состояние</th></tr></thead>
            <tbody>
              {tasks.map((t) => (
                <tr key={t.id}>
                  <td className={t.state === "done" ? "text-gray-400 line-through" : ""}>{t.title}</td>
                  <td className="text-xs">{t.lot ? <Link className="link" href={`/lots/${t.lot.id}`}>{t.lot.purchase.number}</Link> : "-"}</td>
                  <td className="text-xs">{t.assignee?.name ?? "-"}</td>
                  <td className="text-xs">{fmtDate(t.dueDate)}</td>
                  <td><form action={toggleTaskAction}><input type="hidden" name="id" value={t.id} /><button className="btn-secondary py-1 text-xs">{t.state === "open" ? "Отметить выполненной" : "Открыть снова"}</button></form></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
