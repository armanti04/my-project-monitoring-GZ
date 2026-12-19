"use client";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function MonthsChart({ data }: { data: { month: string; found: number; matched: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ left: -20, right: 8, top: 8 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
        <Tooltip />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="found" name="Найдено" fill="#93C5FD" radius={[4, 4, 0, 0]} />
        <Bar dataKey="matched" name="Подходящие" fill="#2563EB" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

const RESULT_COLORS: Record<string, string> = { Выиграли: "#16A34A", Проиграли: "#DC2626", Отказались: "#9CA3AF", Подана: "#2563EB" };

export function ResultsChart({ data }: { data: { name: string; value: number }[] }) {
  if (!data.some((d) => d.value)) return <div className="py-16 text-center text-sm text-gray-500">Пока нет результатов участия</div>;
  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={2} label={({ value }) => value}>
          {data.map((d) => <Cell key={d.name} fill={RESULT_COLORS[d.name] ?? "#60A5FA"} />)}
        </Pie>
        <Tooltip />
        <Legend wrapperStyle={{ fontSize: 12 }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

const READY_COLORS: Record<string, string> = { "Есть": "#16A34A", "Проверяется порталом": "#3B82F6", "Частично": "#F59E0B", "Нужна проверка человеком": "#FBBF24", "Просрочен / истекает": "#EF4444", "Нет": "#B91C1C" };

export function ReadinessChart({ data }: { data: { name: string; value: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const total = data.reduce((s, d) => s + d.value, 0);
  if (!total) return <div className="py-16 text-center text-sm text-gray-500">Нет требований по закупкам в работе</div>;
  return (
    <div className="space-y-2.5 py-2">
      {data.map((d) => (
        <div key={d.name}>
          <div className="flex justify-between text-xs text-gray-600"><span>{d.name}</span><span className="font-medium">{d.value}</span></div>
          <div className="mt-0.5 h-2.5 rounded-full bg-gray-100">
            <div className="h-2.5 rounded-full" style={{ width: `${(d.value / max) * 100}%`, background: READY_COLORS[d.name] ?? "#60A5FA" }} />
          </div>
        </div>
      ))}
      <div className="pt-1 text-xs text-gray-500">Всего требований: {total}</div>
    </div>
  );
}
