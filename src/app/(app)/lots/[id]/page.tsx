import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, ExternalLink, FileArchive, RefreshCw, Upload } from "lucide-react";
import { prisma, parseJson } from "@/lib/db";
import { dayKey, fmtDate, fmtDateTime, fmtMoney, timeLeft } from "@/lib/format";
import { feasibility } from "@/core/hints";
import { DOC_TYPES, MATCH_STATUSES, REQUIREMENT_TYPES, STAGES, type DocType, type MatchStatus, type RequirementType } from "@/core/types";
import { Badge, Card, Flash, PageHeader } from "@/components/ui";
import { MatchBadge, RelevanceBadge, VerdictBadge } from "@/components/badges";
import { loadHints } from "@/services/analysis";
import { EVENT_LABELS } from "@/services/events";
import { addCommentAction, createTaskAction, reanalyzeLotAction, setMatchStatusAction, setStageAction, uploadTenderFileAction } from "../../../actions";

const BLOCKING = ["missing", "expired", "partial"];

export default async function LotPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  const { id } = await params;
  const { msg } = await searchParams;
  const lot = await prisma.lot.findUnique({
    where: { id: Number(id) },
    include: {
      purchase: { include: { files: { orderBy: { createdAt: "desc" } } } },
      requirements: { include: { match: true }, orderBy: [{ mandatory: "desc" }, { id: "asc" }] },
      comments: { include: { user: true }, orderBy: { createdAt: "asc" } },
      tasks: { include: { assignee: true }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!lot) notFound();
  const [hints, users, events, docs] = await Promise.all([
    loadHints(),
    prisma.user.findMany({ where: { active: true } }),
    prisma.event.findMany({ where: { objectType: "lot", objectId: lot.id }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.companyDoc.findMany({ select: { id: true, title: true, type: true, path: true } }),
  ]);
  const docById = new Map(docs.map((d) => [d.id, d]));
  const deadline = lot.purchase.acceptEnd;
  const eff = (r: (typeof lot.requirements)[number]) => (r.match?.manualStatus ?? r.match?.status) as MatchStatus | undefined;
  const confirmed = lot.requirements.filter((r) => ["have", "portal"].includes(eff(r) ?? "")).length;
  const blockingTypes = [...new Set(lot.requirements.filter((r) => r.mandatory && BLOCKING.includes(eff(r) ?? "") && r.match?.docType).map((r) => r.match!.docType!))];
  const tech = parseJson<Record<string, string>>(lot.techParams, {});
  const files = lot.purchase.files.filter((f) => f.status !== "replaced");
  const oldFiles = lot.purchase.files.filter((f) => f.status === "replaced");

  return (
    <div className="space-y-6">
      <PageHeader
        title={lot.title}
        subtitle={<>{lot.purchase.number} · лот {lot.lotNumber} · {lot.purchase.customerName ?? "заказчик не указан"}{lot.purchase.customerBin ? ` (БИН ${lot.purchase.customerBin})` : ""}</>}
        actions={
          <>
            {lot.purchase.url && <a className="btn-secondary" href={lot.purchase.url} target="_blank" rel="noreferrer"><ExternalLink size={16} /> На портале</a>}
            <a className="btn-secondary" href={`/api/export/lot/${lot.id}`}><Download size={16} /> Таблица в Excel</a>
            <a className="btn-secondary" href={`/api/zip/${lot.id}`}><FileArchive size={16} /> ZIP документов</a>
            <form action={reanalyzeLotAction}><input type="hidden" name="lotId" value={lot.id} /><button className="btn-secondary"><RefreshCw size={16} /> Проанализировать заново</button></form>
          </>
        }
      />
      <Flash msg={msg} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card p-4"><div className="text-xs text-gray-500">Сумма</div><div className="text-xl font-semibold">{fmtMoney(lot.amount)}</div><div className="text-xs text-gray-500">{lot.purchase.method ?? ""}</div></div>
        <div className="card p-4"><div className="text-xs text-gray-500">До окончания приёма</div><div className="text-xl font-semibold">{timeLeft(deadline)}</div><div className="text-xs text-gray-500">{fmtDateTime(deadline)} (Алматы)</div></div>
        <div className="card p-4"><div className="text-xs text-gray-500">Подтверждено требований</div><div className="text-xl font-semibold">{confirmed} из {lot.requirements.length}</div><div className="text-xs text-gray-500">«Есть» или «Проверяется порталом»</div></div>
        <div className="card p-4"><div className="text-xs text-gray-500">Итог</div><div className="mt-1 [&>span]:whitespace-normal"><VerdictBadge v={lot.verdict} /></div><div className="mt-1"><RelevanceBadge r={lot.relevance} score={lot.score} /></div></div>
      </div>

      {lot.verdictReason && (
        <Card title="Почему такой итог">
          <ul className="list-disc space-y-1 pl-5 text-sm text-gray-700">{lot.verdictReason.split("; ").map((r, i) => <li key={i}>{r}</li>)}</ul>
          <p className="mt-3 text-xs text-gray-500">Окончательное решение об участии принимает человек.</p>
        </Card>
      )}

      <Card title="Работа с закупкой">
        <form action={setStageAction} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="lotId" value={lot.id} />
          <div><label className="label">Этап</label>
            <select className="input" name="stage" defaultValue={lot.stage}>{STAGES.map((s) => <option key={s}>{s}</option>)}</select></div>
          <div><label className="label">Ответственный</label>
            <select className="input" name="assigneeId" defaultValue={lot.assigneeId ?? ""}><option value="">Не назначен</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
          <button className="btn-primary">Сохранить</button>
        </form>
        <div className="mt-3 text-xs text-gray-500">Причина отбора: {parseJson<string[]>(lot.scoreReasons, []).join("; ")}</div>
      </Card>

      <Card title="Требование - Наш документ - Статус - Что делать">
        {lot.requirements.length === 0 ? <div className="text-sm text-gray-500">Требования не извлечены. Загрузите документацию ниже.</div> : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th className="w-1/3">Требование</th><th>Наш документ</th><th>Статус</th><th className="w-1/4">Что делать</th></tr></thead>
              <tbody>
                {lot.requirements.map((r) => {
                  const st = eff(r);
                  const docIds = parseJson<number[]>(r.match?.docIds, []);
                  const hint = r.match?.docType ? hints.get(r.match.docType) : undefined;
                  const f = feasibility(hint, deadline);
                  return (
                    <tr key={r.id}>
                      <td>
                        <div className="font-medium text-gray-900">{r.title}</div>
                        <div className="text-xs text-gray-500">{REQUIREMENT_TYPES[r.type as RequirementType] ?? r.type} · {r.mandatory ? "обязательное" : "необязательное"} · уверенность {Math.round(r.confidence * 100)}%{r.source === "common" ? " · из справочника общих требований" : ""}</div>
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs text-brand-light">Цитата и источник</summary>
                          <blockquote className="mt-1 border-l-2 border-gray-300 pl-2 text-xs italic text-gray-700">{r.quote}</blockquote>
                          <div className="mt-1 text-xs text-gray-500">Файл: {r.fileName ?? "-"}{r.page ? `, стр. ${r.page}` : ""}</div>
                        </details>
                      </td>
                      <td className="text-xs">
                        {docIds.length === 0 ? <span className="text-gray-400">-</span> : docIds.map((d) => {
                          const doc = docById.get(d);
                          return doc ? <div key={d}><Link className="link" href={`/documents/${d}`}>{doc.title ?? DOC_TYPES[doc.type as DocType]}</Link></div> : null;
                        })}
                        {r.match?.calc && <details className="mt-1"><summary className="cursor-pointer text-brand-light">Расчёт</summary><pre className="mt-1 whitespace-pre-wrap text-[11px] text-gray-700">{r.match.calc}</pre></details>}
                      </td>
                      <td className="text-xs">
                        <MatchBadge s={st} manual={!!r.match?.manualStatus} />
                        <div className="mt-1 text-gray-600">{r.match?.explanation}</div>
                        {r.match?.manualStatus && <div className="mt-1 text-gray-500">Изменил: {r.match.changedBy}, {fmtDateTime(r.match.changedAt)}{r.match.manualNote ? ` - «${r.match.manualNote}»` : ""}</div>}
                        <details className="mt-1">
                          <summary className="cursor-pointer text-brand-light">Изменить статус</summary>
                          <form action={setMatchStatusAction} className="mt-1 space-y-1">
                            <input type="hidden" name="requirementId" value={r.id} />
                            <select className="input py-1 text-xs" name="status" defaultValue={r.match?.manualStatus ?? "auto"}>
                              <option value="auto">Автоматически</option>
                              {Object.entries(MATCH_STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                            </select>
                            <input className="input py-1 text-xs" name="note" placeholder="Комментарий" defaultValue={r.match?.manualNote ?? ""} />
                            <button className="btn-secondary py-1 text-xs">Сохранить</button>
                          </form>
                        </details>
                      </td>
                      <td className="text-xs text-gray-700">
                        {st === "have" && "Ничего, документ подтверждён"}
                        {st === "portal" && "Проверьте состояние заранее на egov.kz / kgd.gov.kz"}
                        {st === "review" && "Проверьте по цитате и при необходимости измените статус вручную"}
                        {st && BLOCKING.includes(st) && (hint ? <><div className="font-medium">{hint.title}: {hint.authority}</div><div className={f.feasible ? "text-green-700" : "text-red-700"}>{f.text}</div></> : <div>Порядок получения неизвестен - в справочнике нет подсказки</div>)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {blockingTypes.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {blockingTypes.map((t) => {
            const h = hints.get(t);
            const f = feasibility(h, deadline);
            return (
              <Card key={t} title={`Как получить: ${h?.title ?? t}`}>
                {!h ? <div className="text-sm text-gray-600">Порядок получения неизвестен. Справочник не содержит подсказки - уточните вручную.</div> : (
                  <div className="space-y-2 text-sm">
                    <div><b>Где:</b> {h.authority} {h.url && <a className="link" href={h.url} target="_blank" rel="noreferrer">{h.url}</a>}</div>
                    {h.steps.length > 0 && <div><b>Шаги:</b><ol className="list-decimal pl-5">{h.steps.map((s, i) => <li key={i}>{s}</li>)}</ol></div>}
                    {h.prepare.length > 0 && <div><b>Подготовить:</b> {h.prepare.join(", ")}</div>}
                    <div><b>Срок:</b> {h.obtainable ? (h.durationDays != null ? `около ${h.durationDays} дн.` : "неизвестен") : "быстро получить нельзя"} · <b>Стоимость:</b> {h.cost ?? "не указана"}</div>
                    <div className={f.feasible ? "font-medium text-green-700" : "font-medium text-red-700"}>{f.text}</div>
                    <div className="text-xs text-gray-500">Источник: {h.source ?? "-"} · {h.checkedAt ? `проверено ${fmtDate(h.checkedAt)}` : "не проверено по официальному источнику"}</div>
                    <form action={createTaskAction} className="flex flex-wrap items-end gap-2 border-t border-gray-100 pt-2">
                      <input type="hidden" name="lotId" value={lot.id} />
                      <input type="hidden" name="docType" value={t} />
                      <input type="hidden" name="back" value={`/lots/${lot.id}`} />
                      <input type="hidden" name="title" value={`Получить: ${h.title} (${lot.purchase.number})`} />
                      <div><label className="label">Ответственный</label><select className="input py-1" name="assigneeId"><option value="">-</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
                      <div><label className="label">Срок</label><input className="input py-1" type="date" name="dueDate" defaultValue={f.latestStart ? dayKey(f.latestStart) : ""} /></div>
                      <button className="btn-primary py-1.5">Создать задачу</button>
                    </form>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {lot.tasks.length > 0 && (
        <Card title="Задачи по закупке">
          <ul className="space-y-1 text-sm">{lot.tasks.map((t) => <li key={t.id}><Badge tone={t.state === "done" ? "green" : "yellow"}>{t.state === "done" ? "Выполнена" : "Открыта"}</Badge> {t.title} · {t.assignee?.name ?? "без ответственного"} · до {fmtDate(t.dueDate)}</li>)}</ul>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Параметры услуг из документации">
          {Object.keys(tech).length === 0 ? <div className="text-sm text-gray-500">Не извлечены</div> : (
            <dl className="space-y-1 text-sm">{Object.entries(tech).map(([k, v]) => <div key={k}><dt className="inline font-medium">{k}: </dt><dd className="inline text-gray-700">{v}</dd></div>)}</dl>
          )}
          {lot.contractMonths && <div className="mt-2 text-xs text-gray-500">Срок договора: около {lot.contractMonths} мес. (для проверки действия лицензий)</div>}
        </Card>
        <Card title="Документация закупки">
          {files.length === 0 && <div className="mb-2 text-sm text-gray-500">Файлы не загружены</div>}
          <ul className="space-y-2 text-sm">
            {files.map((f) => (
              <li key={f.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{f.name}</span>
                  {f.status === "ok" && <Badge tone="green">Прочитан</Badge>}
                  {f.status === "manual" && <Badge tone="blue">Загружен вручную</Badge>}
                  {f.status === "error" && <Badge tone="red">Ошибка</Badge>}
                  {f.status === "needs_login" && <Badge tone="yellow">Недоступен без входа</Badge>}
                  {f.ocrQuality != null && f.ocrQuality < 1 && <Badge tone={f.ocrQuality < 0.6 ? "red" : "yellow"}>Качество распознавания {Math.round(f.ocrQuality * 100)}%</Badge>}
                  {f.version > 1 && <Badge tone="blue">Версия {f.version}</Badge>}
                </div>
                {f.error && <div className="text-xs text-red-700">{f.error}</div>}
                {f.diff && <details><summary className="cursor-pointer text-xs text-brand-light">Отличия от предыдущей версии</summary><pre className="whitespace-pre-wrap text-[11px] text-gray-700">{f.diff}</pre></details>}
              </li>
            ))}
          </ul>
          {oldFiles.length > 0 && <div className="mt-2 text-xs text-gray-500">Предыдущих версий файлов: {oldFiles.length}</div>}
          <form action={uploadTenderFileAction} className="mt-3 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
            <input type="hidden" name="lotId" value={lot.id} />
            <input type="file" name="file" required className="text-sm" accept=".pdf,.doc,.docx,.xls,.xlsx,.rtf,.zip,.rar,.txt,.jpg,.jpeg,.png,.tif,.tiff" />
            <button className="btn-secondary"><Upload size={16} /> Загрузить файл вручную</button>
          </form>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="История">
          {events.length === 0 ? <div className="text-sm text-gray-500">Событий нет</div> : (
            <ul className="space-y-2 text-sm">
              {events.map((e) => (
                <li key={e.id}>
                  <div className="text-xs text-gray-500">{fmtDateTime(e.createdAt)} · {EVENT_LABELS[e.type] ?? e.type}</div>
                  <div>{e.title}</div>
                  {e.oldValue && e.newValue && <div className="text-xs text-gray-600">Было: {e.oldValue} → стало: {e.newValue}</div>}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Комментарии">
          <ul className="mb-3 space-y-2 text-sm">
            {lot.comments.map((c) => <li key={c.id}><div className="text-xs text-gray-500">{c.user.name} · {fmtDateTime(c.createdAt)}</div><div className="whitespace-pre-wrap">{c.text}</div></li>)}
            {lot.comments.length === 0 && <li className="text-gray-500">Комментариев нет</li>}
          </ul>
          <form action={addCommentAction} className="space-y-2">
            <input type="hidden" name="lotId" value={lot.id} />
            <textarea className="input" name="text" rows={3} required placeholder="Комментарий" />
            <button className="btn-primary">Добавить</button>
          </form>
        </Card>
      </div>
    </div>
  );
}
