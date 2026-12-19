import Link from "next/link";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/ui";
import { LotsTable } from "@/components/LotsTable";
import { VERDICTS } from "@/core/types";
import { ACTIVE_STAGES } from "@/services/missing";

export default async function MatchedPage({ searchParams }: { searchParams: Promise<{ verdict?: string }> }) {
  const { verdict } = await searchParams;
  const now = new Date();
  const lots = await prisma.lot.findMany({
    where: {
      relevance: "match",
      stage: { in: ACTIVE_STAGES },
      purchase: { OR: [{ acceptEnd: null }, { acceptEnd: { gt: now } }] },
      ...(verdict ? { verdict } : {}),
    },
    include: { purchase: true },
    orderBy: { purchase: { acceptEnd: "asc" } },
  });
  return (
    <div>
      <PageHeader title="Подходящие нам" subtitle="Подходящие закупки, по которым ещё идёт приём заявок. Сначала - с ближайшим сроком." />
      <div className="mb-4 flex flex-wrap gap-2">
        <Link href="/matched" className={!verdict ? "btn-primary py-1.5" : "btn-secondary py-1.5"}>Все</Link>
        {Object.entries(VERDICTS).map(([k, v]) => (
          <Link key={k} href={`/matched?verdict=${k}`} className={verdict === k ? "btn-primary py-1.5" : "btn-secondary py-1.5"}>{v}</Link>
        ))}
      </div>
      <LotsTable lots={lots} />
    </div>
  );
}
