import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { Card, Flash, PageHeader } from "@/components/ui";
import { addKeywordAction, deleteKeywordAction, saveThresholdsAction, updateKeywordAction } from "../../actions";

const KINDS = { code: "Код ЕНС ТРУ / КТРУ (префикс)", ru: "Слово на русском", kk: "Слово на казахском", minus: "Минус-слово" } as const;

export default async function KeywordsPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const { msg } = await searchParams;
  const [kws, s] = await Promise.all([prisma.keyword.findMany({ orderBy: [{ kind: "asc" }, { weight: "desc" }] }), getSettings()]);
  return (
    <div className="space-y-6">
      <PageHeader title="Ключевые слова" subtitle="Балл лота 0-100: сумма весов найденных кодов и слов минус веса минус-слов. Слова ищутся с учётом окончаний." />
      <Flash msg={msg} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Добавить">
          <form action={addKeywordAction} className="space-y-3">
            <div><label className="label">Тип</label><select className="input" name="kind">{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div><label className="label">Значение</label><input className="input" name="value" required placeholder="например, оптоволоконный канал" /></div>
            <div><label className="label">Вес</label><input className="input" name="weight" type="number" min={0} max={100} defaultValue={30} /></div>
            <button className="btn-primary">Добавить</button>
          </form>
        </Card>
        <Card title="Пороги" className="lg:col-span-2">
          <form action={saveThresholdsAction} className="flex flex-wrap items-end gap-3">
            <div><label className="label">Подходит, если балл не меньше</label><input className="input w-40" type="number" name="threshold" min={1} max={100} defaultValue={s.threshold} /></div>
            <div><label className="label">«На проверку», если балл не меньше</label><input className="input w-40" type="number" name="reviewThreshold" min={0} max={100} defaultValue={s.reviewThreshold} /></div>
            <button className="btn-primary">Сохранить и пересчитать</button>
          </form>
          <p className="mt-3 text-xs text-gray-500">Закупки с баллом между порогами попадают в «На проверку»: их нужно посмотреть вручную.</p>
        </Card>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {(Object.keys(KINDS) as (keyof typeof KINDS)[]).map((kind) => (
          <Card key={kind} title={KINDS[kind]}>
            <table className="table">
              <thead><tr><th>Значение</th><th className="w-48">Вес</th><th className="w-24" /></tr></thead>
              <tbody>
                {kws.filter((k) => k.kind === kind).map((k) => (
                  <tr key={k.id}>
                    <td>{k.value}</td>
                    <td>
                      <form action={updateKeywordAction} className="flex gap-1">
                        <input type="hidden" name="id" value={k.id} />
                        <input className="input w-20 py-1" type="number" name="weight" min={0} max={100} defaultValue={k.weight} />
                        <button className="btn-secondary py-1 text-xs">OK</button>
                      </form>
                    </td>
                    <td><form action={deleteKeywordAction}><input type="hidden" name="id" value={k.id} /><button className="btn-danger py-1 text-xs">Удалить</button></form></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        ))}
      </div>
    </div>
  );
}
