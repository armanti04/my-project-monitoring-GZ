import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Download, Play } from "lucide-react";
import { prisma } from "@/lib/db";
import { Flash, PageHeader } from "@/components/ui";
import { LotsTable } from "@/components/LotsTable";
import { VERDICTS } from "@/core/types";
import { runCollectNowAction } from "../../actions";

type SP = { q?: string; relevance?: string; verdict?: string; region?: string; msg?: string };

export default async function LotsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const where: Prisma.LotWhereInput = {};
  if (sp.relevance && sp.relevance !== "all") where.relevance = sp.relevance;
  else if (!sp.relevance) where.relevance = { in: ["match", "review"] };
  if (sp.verdict) where.verdict = sp.verdict;
  if (sp.region) where.region = sp.region;
  if (sp.q) where.OR = [{ title: { contains: sp.q } }, { purchase: { number: { contains: sp.q } } }, { purchase: { customerName: { contains: sp.q } } }];
  const lots = await prisma.lot.findMany({ where, include: { purchase: true }, orderBy: [{ createdAt: "desc" }], take: 300 });

  const tabs = [
    { v: undefined, label: "Подходящие и на проверку" },
    { v: "match", label: "Подходящие" },
    { v: "review", label: "На проверку" },
    { v: "reject", label: "Отсеянные" },
    { v: "all", label: "Все" },
  ];
  const qs = (patch: Partial<SP>) => {
    const p = new URLSearchParams();
    const merged = { ...sp, ...patch, msg: undefined };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `/lots?${p}`;
  };

  return (
    <div>
      <PageHeader
        title="Закупки"
        subtitle="Закупки, найденные на портале. Наведите на балл, чтобы увидеть причину отбора."
        actions={
          <>
            <form action={runCollectNowAction}><input type="hidden" name="back" value="/lots" /><button className="btn-primary"><Play size={16} /> Запустить сбор</button></form>
            <a className="btn-secondary" href="/api/export/lots"><Download size={16} /> Excel</a>
          </>
        }
      />
      <Flash msg={sp.msg} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {tabs.map((t) => (
          <Link key={t.label} href={qs({ relevance: t.v })} className={(sp.relevance ?? undefined) === t.v ? "btn-primary py-1.5" : "btn-secondary py-1.5"}>{t.label}</Link>
        ))}
      </div>
      <form className="mb-4 flex flex-wrap gap-2" action="/lots">
        {sp.relevance && <input type="hidden" name="relevance" value={sp.relevance} />}
        <input className="input max-w-sm" name="q" defaultValue={sp.q} placeholder="Поиск: название, номер, заказчик" />
        <select className="input max-w-xs" name="verdict" defaultValue={sp.verdict ?? ""}>
          <option value="">Любой итог</option>
          {Object.entries(VERDICTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {sp.region && <input type="hidden" name="region" value={sp.region} />}
        <button className="btn-secondary">Найти</button>
        {(sp.q || sp.verdict || sp.region) && <Link href="/lots" className="btn-secondary">Сбросить</Link>}
      </form>
      {sp.region && <div className="mb-3 text-sm text-gray-600">Регион: <b>{sp.region}</b></div>}
      <LotsTable lots={lots} />
    </div>
  );
}
