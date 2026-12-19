import { requireUser } from "@/lib/auth";
import { Card, Flash, PageHeader } from "@/components/ui";
import { updateProfileAction } from "../../actions";

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  const u = await requireUser();
  const { msg } = await searchParams;
  return (
    <div className="max-w-xl space-y-6">
      <PageHeader title="Профиль и уведомления" subtitle={u.email} />
      <Flash msg={msg} />
      <Card>
        <form action={updateProfileAction} className="space-y-3">
          <div><label className="label">Имя</label><input className="input" name="name" defaultValue={u.name} /></div>
          <div><label className="label">Telegram chat_id (узнать можно у бота @userinfobot)</label><input className="input" name="telegramChatId" defaultValue={u.telegramChatId ?? ""} /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="notifyTelegram" defaultChecked={u.notifyTelegram} /> Уведомления в Telegram</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="notifyEmail" defaultChecked={u.notifyEmail} /> Уведомления на email</label>
          <div><label className="label">Новый пароль (пусто - не менять)</label><input className="input" type="password" name="password" autoComplete="new-password" minLength={8} /></div>
          <button className="btn-primary">Сохранить</button>
        </form>
      </Card>
    </div>
  );
}
