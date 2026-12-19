"use client";
import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Activity, Archive, BookOpen, CalendarDays, ClipboardList, FolderOpen, LayoutDashboard, LogOut, Menu, Search, Settings, SquareKanban, Star, Tags, Users, Wifi,
} from "lucide-react";

const NAV = [
  { group: "Мониторинг", items: [
    { href: "/", label: "Дашборд", icon: LayoutDashboard },
    { href: "/lots", label: "Закупки", icon: Search },
    { href: "/keywords", label: "Ключевые слова", icon: Tags },
    { href: "/matched", label: "Подходящие нам", icon: Star },
  ] },
  { group: "Документы", items: [
    { href: "/documents", label: "Документы компании", icon: FolderOpen },
    { href: "/missing", label: "Что получить", icon: ClipboardList },
    { href: "/hints", label: "Справочник «Где получить»", icon: BookOpen },
  ] },
  { group: "Работа с заявками", items: [
    { href: "/funnel", label: "Воронка", icon: SquareKanban },
    { href: "/calendar", label: "Календарь сроков", icon: CalendarDays },
    { href: "/history", label: "История участия", icon: Archive },
  ] },
  { group: "Система", admin: true, items: [
    { href: "/settings", label: "Настройки", icon: Settings },
    { href: "/users", label: "Пользователи", icon: Users },
    { href: "/system", label: "Состояние системы", icon: Activity },
  ] },
];

export function Sidebar({ user, logout }: { user: { name: string; role: string }; logout: () => Promise<void> }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <>
      <div className="sticky top-0 z-30 flex items-center gap-3 border-b border-gray-200 bg-white px-4 py-3 lg:hidden">
        <button className="btn-secondary px-2 py-1" onClick={() => setOpen(!open)} aria-label="Меню">
          <Menu size={18} />
        </button>
        <span className="font-semibold text-brand">Госзакупки: интернет</span>
      </div>
      <aside className={clsx("fixed inset-y-0 left-0 z-40 w-64 transform overflow-y-auto border-r border-gray-200 bg-white transition lg:translate-x-0", open ? "translate-x-0" : "-translate-x-full")}>
        <div className="flex items-center gap-2 px-5 py-5">
          <div className="rounded-lg bg-brand-light p-2 text-white"><Wifi size={18} /></div>
          <div>
            <div className="text-sm font-semibold text-gray-900">Мониторинг закупок</div>
            <div className="text-xs text-gray-500">услуги интернета</div>
          </div>
        </div>
        <nav className="px-3 pb-6">
          {NAV.filter((g) => !g.admin || user.role === "admin").map((g) => (
            <div key={g.group} className="mb-4">
              <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400">{g.group}</div>
              {g.items.map((it) => (
                <Link key={it.href} href={it.href} onClick={() => setOpen(false)}
                  className={clsx("flex items-center gap-3 rounded-lg px-2 py-2 text-sm", active(it.href) ? "bg-blue-50 font-medium text-brand" : "text-gray-700 hover:bg-gray-50")}>
                  <it.icon size={16} />
                  {it.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="border-t border-gray-100 px-5 py-4">
          <Link href="/profile" className="text-sm font-medium text-gray-900 hover:underline">{user.name}</Link>
          <div className="mb-2 text-xs text-gray-500">{user.role === "admin" ? "Администратор" : "Менеджер"}</div>
          <form action={logout}>
            <button className="flex items-center gap-2 text-sm text-gray-600 hover:text-red-700"><LogOut size={14} /> Выйти</button>
          </form>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/20 lg:hidden" onClick={() => setOpen(false)} />}
    </>
  );
}
