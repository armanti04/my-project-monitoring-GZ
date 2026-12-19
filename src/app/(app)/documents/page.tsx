import Link from "next/link";
import path from "node:path";
import { RefreshCw, Upload } from "lucide-react";
import { prisma, parseJson } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { DOC_STATUSES, DOC_TYPES, type DocType } from "@/core/types";
import { Card, Empty, Flash, PageHeader } from "@/components/ui";
import { DocStatusBadge } from "@/components/badges";
import { lotsUsingDocType } from "@/services/reminders";
import { rescanFolderAction, uploadCompanyDocAction } from "../../actions";

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ msg?: string; status?: string }> }) {
  const sp = await searchParams;
  const s = await getSettings();
  const statusFilter = sp.status === "expiring" ? { in: ["expiring", "expired"] } : sp.status || undefined;
  const docs = await prisma.companyDoc.findMany({ where: { deleted: false, ...(statusFilter ? { status: statusFilter } : {}) }, orderBy: [{ type: "asc" }, { path: "asc" }] });
  const lastScan = await prisma.companyDoc.aggregate({ _max: { updatedAt: true } });
  const affected = new Map<string, string[]>();
  for (const d of docs.filter((x) => ["expiring", "expired"].includes(x.status))) {
    affected.set(d.type, await lotsUsingDocType(d.type as DocType));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Документы компании"
        subtitle={<>Папка (только чтение): <code className="rounded bg-gray-100 px-1">{s.docsDir}</code> · последнее изменение реестра: {fmtDateTime(lastScan._max.updatedAt)}</>}
        actions={<form action={rescanFolderAction}><button className="btn-primary"><RefreshCw size={16} /> Пересканировать папку</button></form>}
      />
      <Flash msg={sp.msg} />
      <div className="flex flex-wrap gap-2">
        <Link href="/documents" className={!sp.status ? "btn-primary py-1.5" : "btn-secondary py-1.5"}>Все</Link>
        {Object.entries(DOC_STATUSES).map(([k, v]) => <Link key={k} href={`/documents?status=${k}`} className={sp.status === k ? "btn-primary py-1.5" : "btn-secondary py-1.5"}>{v}</Link>)}
      </div>
      {docs.length === 0 ? <Empty>Документы не найдены. Проверьте путь к папке в настройках и нажмите «Пересканировать папку».</Empty> : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Документ</th><th>Тип</th><th>Номер</th><th>Владелец / БИН</th><th>Выдан</th><th>Действует до</th><th>Статус</th></tr></thead>
            <tbody>
              {docs.map((d) => {
                const m = parseJson<Record<string, string | boolean | null>>(d.manual, {});
                const warnings = parseJson<string[]>(d.warnings, []);
                const type = ((m.type as string) ?? d.type) as DocType;
                const until = "validUntil" in m ? (m.validUntil as string | null) : d.validUntil;
                const perpetual = "perpetual" in m ? Boolean(m.perpetual) : d.perpetual;
                return (
                  <tr key={d.id} className="hover:bg-gray-50">
                    <td className="max-w-xs">
                      <Link className="font-medium text-gray-900 hover:text-brand-light" href={`/documents/${d.id}`}>{(m.title as string) ?? d.title ?? path.basename(d.path)}</Link>
                      <div className="truncate text-xs text-gray-500" title={d.path}>{d.origin === "upload" ? "Загружен вручную · " : ""}{path.basename(d.path)}</div>
                      {Object.keys(m).length > 0 && <div className="text-xs text-blue-700">Есть ручные правки</div>}
                      {warnings.map((w, i) => <div key={i} className="text-xs text-red-700">⚠ {w}</div>)}
                      {affected.get(d.type)?.length ? <div className="text-xs text-amber-700">Влияет на закупки: {affected.get(d.type)!.join(", ")}</div> : null}
                    </td>
                    <td className="text-xs">{DOC_TYPES[type] ?? type}</td>
                    <td className="text-xs">{(m.number as string) ?? d.number ?? "-"}</td>
                    <td className="text-xs">{(m.ownerName as string) ?? d.ownerName ?? "-"}<div className="text-gray-500">{(m.ownerBin as string) ?? d.ownerBin ?? "БИН не найден"}</div></td>
                    <td className="whitespace-nowrap text-xs">{fmtDate(("issuedAt" in m ? (m.issuedAt as string) : d.issuedAt) ?? null)}</td>
                    <td className="whitespace-nowrap text-xs">{perpetual ? "бессрочно" : fmtDate(until ?? null)}</td>
                    <td><DocStatusBadge s={d.status} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Card title="Загрузить документ" className="scroll-mt-4">
        <form id="upload" action={uploadCompanyDocAction} className="flex flex-wrap items-center gap-3">
          <input type="file" name="file" required className="text-sm" accept=".pdf,.doc,.docx,.xls,.xlsx,.rtf,.zip,.rar,.txt,.jpg,.jpeg,.png,.tif,.tiff" />
          <button className="btn-primary"><Upload size={16} /> Загрузить</button>
        </form>
        <p className="mt-2 text-xs text-gray-500">Файл сохраняется в хранилище приложения (data/uploads). Папка компании не изменяется. Новые файлы в папке компании подхватываются автоматически.</p>
      </Card>
    </div>
  );
}
