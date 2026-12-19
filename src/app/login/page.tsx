import { Wifi } from "lucide-react";
import { loginAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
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
        {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Неверный email или пароль</div>}
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" required autoComplete="username" />
        </div>
        <div>
          <label className="label" htmlFor="password">Пароль</label>
          <input className="input" id="password" name="password" type="password" required autoComplete="current-password" />
        </div>
        <button className="btn-primary w-full justify-center">Войти</button>
      </form>
    </div>
  );
}
