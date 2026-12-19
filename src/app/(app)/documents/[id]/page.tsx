import Link from "next/link";
import path from "node:path";
import { notFound } from "next/navigation";
import { prisma, parseJson } from "@/lib/db";
import { dayKey, fmtDateTime } from "@/lib/format";
import { DOC_TYPES } from "@/core/types";
import { Card, Flash, PageHeader } from "@/components/ui";
import { DocStatusBadge } from "@/components/badges";
import { editCompanyDocAction, resetCompanyDocManualAction } from "../../../actions";

const iso = (v: unknown) => (v ? dayKey(new Date(v as string)) : "");

export default async function DocPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string }> }) {
  const { id } = await params;
  const { msg } = await searchParams;
  const d = await prisma.companyDoc.findUnique({ where: { id: Number(id) } });
  if (!d) notFound();
  const m = parseJson<Record<string, unknown>>(d.manual, {});
  const v = (k: keyof typeof d) => (k in m ? m[k as string] : d[k]);
  const warnings = parseJson<string[]>(d.warnings, []);

  return (
    <div className="space-y-6">
      <PageHeader title={(v("title") as string) ?? path.basename(d.path)} subtitle={d.path} actions={<Link href="/documents" className="btn-secondary">← К реестру</Link>} />
      <Flash msg={msg} />
      <div className="flex flex-wrap items-center gap-2"><DocStatusBadge s={d.status} />{warnings.map((w, i) => <span key={i} className="text-sm text-red-700">⚠ {w}</span>)}</div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Данные документа (можно исправить вручную)">
          <form action={editCompanyDocAction} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={d.id} />
            <div className="sm:col-span-2"><label className="label">Название</label><input className="input" name="title" defaultValue={(v("title") as string) ?? ""} /></div>
            <div><label className="label">Тип</label><select className="input" name="type" defaultValue={v("type") as string}>{Object.entries(DOC_TYPES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
            <div><label className="label">Номер</label><input className="input" name="number" defaultValue={(v("number") as string) ?? ""} /></div>
            <div><label className="label">Владелец</label><input className="input" name="ownerName" defaultValue={(v("ownerName") as string) ?? ""} /></div>
            <div><label className="label">БИН владельца</label><input className="input" name="ownerBin" defaultValue={(v("ownerBin") as string) ?? ""} /></div>
            <div><label className="label">Дата выдачи</label><input className="input" type="date" name="issuedAt" defaultValue={iso(v("issuedAt"))} /></div>
            <div><label className="label">Действует до</label><input className="input" type="date" name="validUntil" defaultValue={iso(v("validUntil"))} /></div>
            <div><label className="label">Период оказания услуг: с</label><input className="input" type="date" name="periodFrom" defaultValue={iso(v("periodFrom"))} /></div>
            <div><label className="label">по</label><input className="input" type="date" name="periodTo" defaultValue={iso(v("periodTo"))} /></div>
            <div className="sm:col-span-2"><label className="label">Предмет (для договоров)</label><input className="input" name="subject" defaultValue={(v("subject") as string) ?? ""} /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="perpetual" defaultChecked={Boolean(v("perpetual"))} /> Бессрочный</label>
            <div className="flex gap-2 sm:col-span-2"><button className="btn-primary">Сохранить правки</button></div>
          </form>
          {Object.keys(m).length > 0 && (
            <form action={resetCompanyDocManualAction} className="mt-3 border-t border-gray-100 pt-3">
              <input type="hidden" name="id" value={d.id} />
              <div className="mb-2 text-xs text-gray-500">Ручные правки: {m.editedBy ? `${m.editedBy}, ${fmtDateTime(m.editedAt as string)}` : "есть"}</div>
              <button className="btn-danger">Сбросить ручные правки</button>
            </form>
          )}
        </Card>
        <Card title="Распознанный текст">
          {d.error && <div className="mb-2 text-sm text-red-700">{d.error}</div>}
          <pre className="max-h-[480px] overflow-auto whitespace-pre-wrap text-xs text-gray-700">{d.text || "Текст не извлечён"}</pre>
        </Card>
      </div>
    </div>
  );
}
