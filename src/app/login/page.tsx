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
    <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(ellipse_at_top,#1F5BFF_0%,#0A1640_45%,#050A1F_80%)] p-4">
      <form action={loginAction} className="card w-full max-w-sm space-y-4 p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Логотип Сапа Телеком" className="h-12 w-12 rounded-lg" />
          <div>
            <div className="font-semibold">ТОО «Сапа Телеком»</div>
            <div className="text-xs text-gray-500">Мониторинг госзакупок · вход для сотрудников</div>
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
