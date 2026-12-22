import Link from "next/link";
import { CalendarDays, CircleCheck, ClipboardList, Download, FileText, FolderOpen, Plus, RefreshCw, Star, TriangleExclamationPoint, Upload } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { getSettings, getState } from "@/lib/settings";
import { dayKey, fmtDate, fmtDateTime, fmtMoney, monthKey, timeLeft } from "@/lib/format";
import { MATCH_STATUSES, type MatchStatus } from "@/core/types";
import { DAY_MS } from "@/core/text";
import { Card, Flash, PageHeader, StatCard } from "@/components/ui";
import { VerdictBadge } from "@/components/badges";
import { MonthsChart, ReadinessChart, ResultsChart } from "@/components/charts";
import { KzMap } from "@/components/KzMap";
import { MonthCalendar } from "@/components/Calendar";
import { ACTIVE_STAGES, aggregateMissing } from "@/services/missing";
import { rescanFolderAction } from "../actions";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ msg?: string; denied?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser();
  const s = await getSettings();
  const now = new Date();
  const weekAhead = new Date(now.getTime() + 7 * DAY_MS);
  const activeWhere = { relevance: "match", stage: { in: ACTIVE_STAGES }, purchase: { acceptEnd: { gt: now } } };

  const [newLots, canLots, canIfLots, soonLots, expDocs, latest, allLots, finals, matches, missing, lastOk] = await Promise.all([
    prisma.lot.count({ where: { relevance: "match", createdAt: { gte: new Date(now.getTime() - 7 * DAY_MS) } } }),
    prisma.lot.count({ where: { ...activeWhere, verdict: "can" } }),
    prisma.lot.count({ where: { ...activeWhere, verdict: "can_if" } }),
    prisma.lot.count({ where: { relevance: "match", stage: { in: ACTIVE_STAGES }, purchase: { acceptEnd: { gt: now, lt: weekAhead } } } }),
    prisma.companyDoc.count({ where: { deleted: false, status: { in: ["expiring", "expired"] } } }),
    prisma.lot.findMany({ where: activeWhere, include: { purchase: true }, orderBy: { createdAt: "desc" }, take: 6 }),
    prisma.lot.findMany({ where: { relevance: { not: "reject" } }, select: { relevance: true, region: true, createdAt: true, purchase: { select: { publishedAt: true, acceptEnd: true, number: true } }, id: true, title: true, stage: true } }),
    prisma.lot.groupBy({ by: ["stage"], _count: true, where: { stage: { in: ["Выиграли", "Проиграли", "Отказались", "Подана"] } } }),
    prisma.match.findMany({ where: { requirement: { lot: activeWhere } }, select: { status: true, manualStatus: true } }),
    aggregateMissing(now),
    getState<string | null>("lastCollectOk", null),
  ]);

  // Закупки по месяцам за полгода.
  const months: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now);
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - i);
    months.push(monthKey(d));
  }
  const byMonth = months.map((m) => {
    const lots = allLots.filter((l) => monthKey(l.purchase.publishedAt ?? l.createdAt) === m);
    return { month: m.slice(5) + "." + m.slice(2, 4), found: lots.length, matched: lots.filter((l) => l.relevance === "match").length };
  });
  const results = ["Выиграли", "Проиграли", "Отказались", "Подана"].map((n) => ({ name: n, value: finals.find((f) => f.stage === n)?._count ?? 0 }));
  const readiness = (Object.keys(MATCH_STATUSES) as MatchStatus[]).map((k) => ({ name: MATCH_STATUSES[k], value: matches.filter((m) => (m.manualStatus ?? m.status) === k).length }));
  const regionCounts: Record<string, number> = {};
  for (const l of allLots.filter((x) => x.relevance === "match")) {
    const k = l.region ?? "__none__";
    regionCounts[k] = (regionCounts[k] ?? 0) + 1;
  }
  const [y, m] = dayKey(now).split("-").map(Number);
  const calEvents = allLots
    .filter((l) => l.relevance === "match" && l.purchase.acceptEnd && ACTIVE_STAGES.includes(l.stage))
    .map((l) => ({ date: l.purchase.acceptEnd!, label: l.title, href: `/lots/${l.id}`, tone: (l.purchase.acceptEnd! < weekAhead ? "red" : "blue") as "red" | "blue" }));

  return (
    <div className="space-y-6">
      {sp.denied && <Flash tone="red" msg="Раздел доступен только администратору" />}
      <Flash msg={sp.msg} />
      <div className="rounded-card bg-gradient-to-r from-brand-night via-brand to-brand-light p-5 text-white shadow-sm">
        <div className="text-lg font-semibold">Здравствуйте, {user.name}!</div>
        <div className="mt-1 text-sm text-blue-100">
          {s.companyName}: за неделю найдено подходящих закупок - {newLots}, можно участвовать - {canLots}, нужно дополучить документы - {canIfLots}, сроков на этой неделе - {soonLots}.
        </div>
        <div className="mt-2 text-xs text-blue-200">
          Последнее обновление с портала: {lastOk ? fmtDateTime(lastOk) : s.collectEnabled ? "ещё не было" : "сбор выключен (демо-режим или этап 0)"}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Новые закупки (7 дн.)" value={newLots} icon={<Star size={18} />} href="/matched" />
        <StatCard label="Можно участвовать" value={canLots} tone="green" icon={<CircleCheck size={18} />} href="/matched?verdict=can" />
        <StatCard label="Не хватает документов" value={canIfLots} tone="yellow" icon={<ClipboardList size={18} />} href="/missing" />
        <StatCard label="Срок на этой неделе" value={soonLots} tone="red" icon={<CalendarDays size={18} />} href="/calendar" />
        <StatCard label="Истекают документы" value={expDocs} tone={expDocs ? "red" : "green"} icon={<TriangleExclamationPoint size={18} />} href="/documents?status=expiring" />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Последние подходящие закупки" action={<Link href="/matched" className="link text-sm">Все</Link>}>
          {latest.length === 0 ? <div className="text-sm text-gray-500">Пока нет подходящих закупок</div> : (
            <div className="divide-y divide-gray-100">
              {latest.map((l) => (
                <Link key={l.id} href={`/lots/${l.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:bg-gray-50">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-gray-900">{l.title}</div>
                    <div className="text-xs text-gray-500">{l.purchase.number} · {l.purchase.customerName ?? "-"} · {fmtMoney(l.amount)}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-500">{timeLeft(l.purchase.acceptEnd)}</span>
                    <VerdictBadge v={l.verdict} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Card>
        <Card title="Что получить в первую очередь" action={<Link href="/missing" className="link text-sm">Подробнее</Link>}>
          {missing.length === 0 ? <div className="text-sm text-gray-500">Недостающих документов нет</div> : (
            <ul className="space-y-3">
              {missing.slice(0, 5).map((g) => (
                <li key={g.docType} className="text-sm">
                  <div className="font-medium text-gray-900">{g.title}</div>
                  <div className="text-xs text-gray-500">
                    Нужен в {g.lots.length} закуп.{g.unlocks ? `, откроет ${g.unlocks}` : ""}
                    {g.earliest ? ` · обратиться до ${fmtDate(g.earliest)}` : g.hint?.obtainable === false ? " · быстро не получить" : " · срок неизвестен"}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Закупки по месяцам"><MonthsChart data={byMonth} /></Card>
        <Card title="Результаты участия"><ResultsChart data={results} /></Card>
        <Card title="Готовность по документам (закупки в работе)"><ReadinessChart data={readiness} /></Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Подходящие закупки по регионам"><KzMap counts={regionCounts} /></Card>
        <Card title="Календарь сроков" action={<Link href="/calendar" className="link text-sm">Открыть</Link>}>
          <MonthCalendar year={y} month={m - 1} events={calEvents} compact />
        </Card>
      </div>

      <Card title="Быстрые действия">
        <div className="flex flex-wrap gap-2">
          <Link href="/keywords" className="btn-secondary"><Plus size={16} /> Добавить слово</Link>
          <form action={rescanFolderAction}>
            <input type="hidden" name="back" value="/" />
            <button className="btn-secondary"><RefreshCw size={16} /> Пересканировать папку</button>
          </form>
          <Link href="/documents#upload" className="btn-secondary"><Upload size={16} /> Загрузить документ</Link>
          <a href="/api/export/lots" className="btn-secondary"><Download size={16} /> Выгрузить в Excel</a>
          <Link href="/documents" className="btn-secondary"><FolderOpen size={16} /> Реестр документов</Link>
          <Link href="/lots" className="btn-secondary"><FileText size={16} /> Все закупки</Link>
        </div>
      </Card>
    </div>
  );
}
