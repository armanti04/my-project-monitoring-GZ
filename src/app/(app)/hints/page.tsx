import { prisma, parseJson } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { Badge, Card, Flash, PageHeader } from "@/components/ui";
import { saveHintAction } from "../../actions";

export default async function HintsPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const user = await requireUser();
  const hints = await prisma.hint.findMany({ orderBy: { title: "asc" } });
  const admin = user.role === "admin";
  return (
    <div className="space-y-6">
      <PageHeader title="Справочник «Где получить»" subtitle="Подсказки по получению документов. Перед запуском каждую нужно проверить по официальному источнику и отметить дату проверки." />
      <Flash msg={msg} />
      <div className="grid gap-4 lg:grid-cols-2">
        {hints.map((h) => {
          const steps = parseJson<string[]>(h.steps, []);
          const prepare = parseJson<string[]>(h.prepare, []);
          return (
            <Card key={h.id} title={h.title} action={h.checkedAt ? <Badge tone="green">Проверено {fmtDate(h.checkedAt)}</Badge> : <Badge tone="yellow">Не проверено</Badge>}>
              {admin ? (
                <form action={saveHintAction} className="grid gap-2 text-sm">
                  <input type="hidden" name="id" value={h.id} />
                  <div><label className="label">Название</label><input className="input" name="title" defaultValue={h.title} /></div>
                  <div><label className="label">Где получить (орган)</label><input className="input" name="authority" defaultValue={h.authority} /></div>
                  <div><label className="label">Ссылка</label><input className="input" name="url" defaultValue={h.url ?? ""} /></div>
                  <div><label className="label">Шаги (по одному в строке)</label><textarea className="input" rows={3} name="steps" defaultValue={steps.join("\n")} /></div>
                  <div><label className="label">Что подготовить (по одному в строке)</label><textarea className="input" rows={2} name="prepare" defaultValue={prepare.join("\n")} /></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className="label">Срок, дней (пусто - неизвестен)</label><input className="input" type="number" min={0} name="durationDays" defaultValue={h.durationDays ?? ""} /></div>
                    <div><label className="label">Стоимость</label><input className="input" name="cost" defaultValue={h.cost ?? ""} /></div>
                  </div>
                  <div><label className="label">Источник сведений</label><input className="input" name="source" defaultValue={h.source ?? ""} /></div>
                  <label className="flex items-center gap-2"><input type="checkbox" name="obtainable" defaultChecked={h.obtainable} /> Можно получить к сроку (снимите для опыта и подобного)</label>
                  <label className="flex items-center gap-2"><input type="checkbox" name="checked" /> Я проверил сведения по официальному источнику сегодня</label>
                  <div><button className="btn-primary">Сохранить</button></div>
                </form>
              ) : (
                <div className="space-y-1 text-sm">
                  <div><b>Где:</b> {h.authority} {h.url && <a className="link" href={h.url} target="_blank" rel="noreferrer">{h.url}</a>}</div>
                  {steps.length > 0 && <ol className="list-decimal pl-5">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>}
                  {prepare.length > 0 && <div><b>Подготовить:</b> {prepare.join(", ")}</div>}
                  <div><b>Срок:</b> {h.obtainable ? (h.durationDays != null ? `около ${h.durationDays} дн.` : "неизвестен") : "быстро получить нельзя"} · <b>Стоимость:</b> {h.cost ?? "-"}</div>
                  <div className="text-xs text-gray-500">Источник: {h.source ?? "-"}</div>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
