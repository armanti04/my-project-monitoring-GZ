import Link from "next/link";
import { REGIONS } from "@/scraper/regions";

/** Схематичная карта Казахстана: регионы расположены приблизительно по географии, цвет - число закупок. */
export function KzMap({ counts }: { counts: Record<string, number> }) {
  const max = Math.max(1, ...Object.values(counts));
  const shade = (n: number) => (n === 0 ? "#F3F4F6" : `rgba(37, 99, 235, ${0.18 + (0.72 * n) / max})`);
  const unknown = counts["__none__"] ?? 0;
  return (
    <div>
      <div className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: 28 }).map((_, i) => {
          const x = i % 7;
          const y = Math.floor(i / 7);
          const r = REGIONS.find((g) => g.x === x && g.y === y);
          if (!r) return <div key={i} />;
          const n = counts[r.name] ?? 0;
          return (
            <Link key={i} href={`/lots?region=${encodeURIComponent(r.name)}`} title={`${r.name}: ${n}`}
              className="flex aspect-[4/3] flex-col items-center justify-center rounded-md border border-white text-center hover:ring-2 hover:ring-blue-300"
              style={{ background: shade(n), color: n / max > 0.5 ? "white" : "#1F2937" }}>
              <span className="w-full truncate px-0.5 text-[9px] leading-tight sm:text-[10px]">{r.short}</span>
              <span className="text-sm font-semibold">{n}</span>
            </Link>
          );
        })}
      </div>
      <div className="mt-2 text-xs text-gray-500">Схема, не масштаб. Нажмите на регион, чтобы открыть его закупки.{unknown ? ` Регион не определён: ${unknown}.` : ""}</div>
    </div>
  );
}
