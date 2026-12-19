import { Wifi } from "lucide-react";
import { loginAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  // Публичное демо: показываем вход демо-менеджера (данные вымышленные и сбрасываются при перезапуске).
  const demo =
    process.env.PUBLIC_DEMO === "1" && process.env.DEMO_MANAGER_PASSWORD
      ? { email: process.env.DEMO_MANAGER_EMAIL ?? "manager@example.local", password: process.env.DEMO_MANAGER_PASSWORD }
      : null;
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form action={loginAction} className="card w-full max-w-sm space-y-4 p-6">
        <div className="flex items-center gap-2">
          <div className="rounded-lg bg-brand-light p-2 text-white"><Wifi size={18} /></div>
          <div>
            <div className="font-semibold">Мониторинг госзакупок</div>
            <div className="text-xs text-gray-500">Вход для сотрудников</div>
          </div>
        </div>
        {demo && (
          <div className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
            Демо-версия на вымышленных данных. Вход: <b>{demo.email}</b>, пароль <b>{demo.password}</b> (уже подставлены).
            Изменения сбрасываются при перезапуске сайта.
          </div>
        )}
        {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Неверный email или пароль</div>}
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" required autoComplete="username" defaultValue={demo?.email} />
        </div>
        <div>
          <label className="label" htmlFor="password">Пароль</label>
          <input className="input" id="password" name="password" type="password" required autoComplete="current-password" defaultValue={demo?.password} />
        </div>
        <button className="btn-primary w-full justify-center">Войти</button>
      </form>
    </div>
  );
}
