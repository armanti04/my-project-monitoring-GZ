import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { Card, Flash, PageHeader } from "@/components/ui";
import { createUserAction, updateUserAction } from "../../actions";

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ msg?: string }> }) {
  await requireAdmin();
  const { msg } = await searchParams;
  const users = await prisma.user.findMany({ orderBy: { createdAt: "asc" } });
  return (
    <div className="space-y-6">
      <PageHeader title="Пользователи" subtitle="Менеджер: закупки, требования, документы, задачи, экспорт. Администратор: всё это, а также настройки, справочники, пользователи и состояние системы." />
      <Flash msg={msg} />
      <Card title="Пользователи">
        <table className="table">
          <thead><tr><th>Имя / email</th><th>Роль</th><th>Активен</th><th>Новый пароль</th><th /></tr></thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}<div className="text-xs text-gray-500">{u.email}</div></td>
                <td colSpan={4}>
                  <form action={updateUserAction} className="flex flex-wrap items-center gap-3">
                    <input type="hidden" name="id" value={u.id} />
                    <select className="input w-40 py-1" name="role" defaultValue={u.role}><option value="manager">Менеджер</option><option value="admin">Администратор</option></select>
                    <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="active" defaultChecked={u.active} /> активен</label>
                    <input className="input w-48 py-1" type="password" name="password" placeholder="не менять" autoComplete="new-password" />
                    <button className="btn-secondary py-1 text-xs">Сохранить</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card title="Добавить пользователя">
        <form action={createUserAction} className="grid gap-3 md:grid-cols-5">
          <input className="input" name="name" placeholder="Имя" />
          <input className="input" name="email" type="email" placeholder="Email" required />
          <input className="input" name="password" type="password" placeholder="Пароль (от 8 символов)" required minLength={8} autoComplete="new-password" />
          <select className="input" name="role"><option value="manager">Менеджер</option><option value="admin">Администратор</option></select>
          <button className="btn-primary">Создать</button>
        </form>
      </Card>
    </div>
  );
}
