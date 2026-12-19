import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { REQUIREMENT_TYPES, type RequirementType } from "@/core/types";
import { Card, Flash, PageHeader } from "@/components/ui";
import { saveCommonReqAction, saveSettingsAction } from "../../actions";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  await requireAdmin();
  const { msg } = await searchParams;
  const [s, common] = await Promise.all([getSettings(), prisma.commonRequirement.findMany()]);
  const channels = { telegram: Boolean(process.env.TELEGRAM_BOT_TOKEN), email: Boolean(process.env.SMTP_HOST) };
  return (
    <div className="space-y-6">
      <PageHeader title="Настройки" />
      <Flash msg={msg} />
      <form action={saveSettingsAction} className="grid gap-6 lg:grid-cols-2">
        <Card title="Компания и папка документов">
          <div className="space-y-3">
            <div><label className="label">Название компании</label><input className="input" name="companyName" defaultValue={s.companyName} /></div>
            <div><label className="label">БИН компании (документы с другим БИН не засчитываются)</label><input className="input" name="companyBin" defaultValue={s.companyBin} pattern="\d{12}" title="12 цифр" /></div>
            <div><label className="label">Путь к папке документов (только чтение)</label><input className="input" name="docsDir" defaultValue={s.docsDir} /></div>
            <div><label className="label">«Истекает», если до окончания срока осталось дней</label><input className="input" type="number" name="docExpiringDays" min={1} max={365} defaultValue={s.docExpiringDays} /></div>
          </div>
        </Card>
        <Card title="Сбор с портала">
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="collectEnabled" defaultChecked={s.collectEnabled} /> Собирать автоматически</label>
            <div><label className="label">Интервал, минут (не меньше 30)</label><input className="input" type="number" name="collectIntervalMinutes" min={30} defaultValue={s.collectIntervalMinutes} /></div>
            <div><label className="label">Страниц поиска на один запрос</label><input className="input" type="number" name="maxSearchPages" min={1} max={10} defaultValue={s.maxSearchPages} /></div>
            <p className="text-xs text-gray-500">Один поток, паузы 2-5 секунд, увеличение паузы при ответах 429 и 5xx, соблюдение robots.txt. Перед включением выполните этап 0: проверьте доступность страниц и документов без входа.</p>
          </div>
        </Card>
        <Card title="Уведомления">
          <div className="space-y-3 text-sm">
            <div>Telegram: {channels.telegram ? "бот настроен" : "не настроен (TELEGRAM_BOT_TOKEN в .env)"} · Email: {channels.email ? "SMTP настроен" : "не настроен (SMTP_* в .env)"}</div>
            <div><label className="label">Общие чаты Telegram (chat_id через запятую)</label><input className="input" name="telegramChatIds" defaultValue={s.telegramChatIds} /></div>
            <p className="text-xs text-gray-500">Личные чаты и email каждый пользователь настраивает в своём профиле.</p>
          </div>
        </Card>
        <Card title="Анализ документов">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="externalLlmEnabled" defaultChecked={s.externalLlmEnabled} /> Разрешить отправку текста документов внешней языковой модели</label>
          <p className="mt-2 text-xs text-gray-500">По умолчанию выключено: документы компании не отправляются внешним сервисам. В этой версии анализ выполняется только правилами; флаг зарезервирован для подключения модели (в том числе локальной).</p>
        </Card>
        <div className="lg:col-span-2"><button className="btn-primary">Сохранить настройки</button></div>
      </form>

      <Card title="Справочник общих требований">
        <p className="mb-3 text-xs text-gray-500">Добавляются к каждому лоту, если не найдены в документации. Источник: ст. 11 Закона РК «О государственных закупках» № 106-VIII и Правила осуществления госзакупок (adilet.zan.kz) - сверьте с действующей редакцией.</p>
        <div className="space-y-4">
          {common.map((c) => (
            <form key={c.id} action={saveCommonReqAction} className="grid gap-2 rounded-lg border border-gray-200 p-3 text-sm md:grid-cols-2">
              <input type="hidden" name="id" value={c.id} />
              <div className="md:col-span-2 text-xs text-gray-500">{REQUIREMENT_TYPES[c.type as RequirementType] ?? c.type}</div>
              <div><label className="label">Название</label><input className="input" name="title" defaultValue={c.title} /></div>
              <div><label className="label">Источник</label><input className="input" name="source" defaultValue={c.source} /></div>
              <div className="md:col-span-2"><label className="label">Текст</label><textarea className="input" rows={2} name="text" defaultValue={c.text} /></div>
              <label className="flex items-center gap-2"><input type="checkbox" name="portalChecked" defaultChecked={c.portalChecked} /> Проверяется порталом</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="mandatory" defaultChecked={c.mandatory} /> Обязательное</label>
              <div><button className="btn-secondary">Сохранить</button></div>
            </form>
          ))}
        </div>
      </Card>
    </div>
  );
}
