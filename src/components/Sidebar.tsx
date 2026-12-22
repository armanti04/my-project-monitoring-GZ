"use client";
import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Activity, Archive, BookOpen, CalendarDays, ClipboardList, FolderOpen, LayoutDashboard, LogOut, Menu, Search, Settings, SquareKanban, Star, Tags, Users,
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
      <div className="sticky top-0 z-30 flex items-center gap-3 bg-brand-night px-4 py-2.5 text-white lg:hidden">
        <button className="rounded-lg border border-white/20 p-1.5 hover:bg-white/10" onClick={() => setOpen(!open)} aria-label="Меню">
          <Menu size={18} />
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" className="h-8 w-8 rounded-md" />
        <span className="font-semibold">Сапа Телеком</span>
      </div>
      <aside className={clsx("fixed inset-y-0 left-0 z-40 flex w-64 transform flex-col overflow-y-auto bg-gradient-to-b from-brand-night to-brand-deep text-white transition lg:translate-x-0", open ? "translate-x-0" : "-translate-x-full")}>
        <div className="flex items-center gap-3 px-5 py-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Логотип Сапа Телеком" className="h-11 w-11 rounded-lg ring-1 ring-white/15" />
          <div>
            <div className="text-sm font-semibold">Сапа Телеком</div>
            <div className="text-xs text-blue-200/80">Мониторинг госзакупок</div>
          </div>
        </div>
        <nav className="flex-1 px-3 pb-6">
          {NAV.filter((g) => !g.admin || user.role === "admin").map((g) => (
            <div key={g.group} className="mb-4">
              <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-blue-200/50">{g.group}</div>
              {g.items.map((it) => (
                <Link key={it.href} href={it.href} onClick={() => setOpen(false)}
                  className={clsx("flex items-center gap-3 rounded-lg px-2 py-2 text-sm transition",
                    active(it.href) ? "bg-brand-light font-medium text-white shadow-[0_0_18px_rgba(31,91,255,0.45)]" : "text-blue-100/80 hover:bg-white/10 hover:text-white")}>
                  <it.icon size={16} />
                  {it.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="border-t border-white/10 px-5 py-4">
          <Link href="/profile" className="text-sm font-medium text-white hover:underline">{user.name}</Link>
          <div className="mb-2 text-xs text-blue-200/70">{user.role === "admin" ? "Администратор" : "Менеджер"}</div>
          <form action={logout}>
            <button className="flex items-center gap-2 text-sm text-blue-100/80 hover:text-red-300"><LogOut size={14} /> Выйти</button>
          </form>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/20 lg:hidden" onClick={() => setOpen(false)} />}
    </>
  );
}
