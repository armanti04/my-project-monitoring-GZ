import clsx from "clsx";
import Link from "next/link";
import type { Tone } from "@/core/types";

export function Card({ title, action, children, className }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={clsx("card", className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-gray-900">{title}</h2>
          {action}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

const TONES: Record<Tone, string> = {
  green: "bg-green-50 text-green-800 ring-green-600/20",
  yellow: "bg-amber-50 text-amber-800 ring-amber-600/20",
  red: "bg-red-50 text-red-800 ring-red-600/20",
  blue: "bg-blue-50 text-blue-800 ring-blue-600/20",
  gray: "bg-gray-100 text-gray-700 ring-gray-500/20",
};
const DOTS: Record<Tone, string> = { green: "bg-green-500", yellow: "bg-amber-500", red: "bg-red-500", blue: "bg-blue-500", gray: "bg-gray-400" };

/** Цвет всегда сопровождается текстом. */
export function Badge({ tone, children, title }: { tone: Tone; children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={clsx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", TONES[tone])}>
      <span className={clsx("h-1.5 w-1.5 rounded-full", DOTS[tone])} />
      {children}
    </span>
  );
}

export function StatCard({ label, value, hint, icon, tone = "blue", href }: { label: string; value: React.ReactNode; hint?: string; icon: React.ReactNode; tone?: Tone; href?: string }) {
  const body = (
    <div className="card flex items-start gap-3 p-4 transition hover:shadow-md">
      <div className={clsx("rounded-lg p-2", TONES[tone])}>{icon}</div>
      <div className="min-w-0">
        <div className="text-xs text-gray-500">{label}</div>
        <div className="text-2xl font-semibold text-gray-900">{value}</div>
        {hint && <div className="truncate text-xs text-gray-500">{hint}</div>}
      </div>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-gray-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500">{children}</div>;
}

export function Flash({ msg, tone = "green" }: { msg?: string | null; tone?: Tone }) {
  if (!msg) return null;
  return <div className={clsx("mb-4 rounded-lg px-4 py-2 text-sm ring-1 ring-inset", TONES[tone])}>{msg}</div>;
}
